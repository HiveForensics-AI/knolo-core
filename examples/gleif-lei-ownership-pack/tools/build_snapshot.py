#!/usr/bin/env python3
"""Refresh the pinned GLEIF snapshot from the latest Golden Copy publish.

Downloads the official GLEIF Golden Copy Level 1 (lei2) and Level 2 (rr)
CSV files (CC0 1.0), extracts the complete Level 2 relationship graph with
a strict field whitelist, excludes sole proprietors (natural persons),
and rewrites data/entities.jsonl.gz, data/edges.jsonl.gz and the counts
and hashes in data/manifest.json. After refreshing, rerun
tools/name_collision_audit.py, then build.mjs, update the README pins,
and run verify.mjs.

Fail-loud contract: every upstream assumption (publish schema, file
URLs, CDF versions, record counts, required CSV columns, duplicate
keys, non-empty graph) is validated before anything on disk is touched.
Snapshot files and the manifest are written to temporary files first and
only moved into place after all validation passes, so a schema change
upstream aborts the refresh instead of silently rotting the snapshot.

Usage: python3 examples/gleif-lei-ownership-pack/tools/build_snapshot.py
"""
import collections
import csv
import gzip
import hashlib
import io
import json
import os
import re
import sys
import urllib.parse
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
LATEST = "https://goldencopy.gleif.org/api/v2/golden-copies/publishes/latest"
ALLOWED_HOST = "goldencopy.gleif.org"

ENTITY_FIELDS = {
    "lei": "LEI",
    "name": "Entity.LegalName",
    "juris": "Entity.LegalJurisdiction",
    "cat": "Entity.EntityCategory",
    "subcat": "Entity.EntitySubCategory",
    "form": "Entity.LegalForm.EntityLegalFormCode",
    "ra": "Entity.RegistrationAuthority.RegistrationAuthorityID",
    "ra_id": "Entity.RegistrationAuthority.RegistrationAuthorityEntityID",
    "estatus": "Entity.EntityStatus",
    "created": "Entity.EntityCreationDate",
    "legal_city": "Entity.LegalAddress.City",
    "legal_cc": "Entity.LegalAddress.Country",
    "hq_city": "Entity.HeadquartersAddress.City",
    "hq_cc": "Entity.HeadquartersAddress.Country",
    "rstatus": "Registration.RegistrationStatus",
    "renewal": "Registration.NextRenewalDate",
    "initial": "Registration.InitialRegistrationDate",
    "lou": "Registration.ManagingLOU",
    "valid": "Registration.ValidationSources",
    "successor": "Entity.SuccessorEntity.1.SuccessorLEI",
    "conformity": "ConformityFlag",
}
EDGE_FIELDS = {
    "c": "Relationship.StartNode.NodeID",
    "p": "Relationship.EndNode.NodeID",
    "t": "Relationship.RelationshipType",
    "s": "Relationship.RelationshipStatus",
    "v": "Registration.ValidationSources",
    "rs": "Registration.RegistrationStatus",
}


def fail(message):
    raise SystemExit(f"refresh aborted, snapshot untouched: {message}")


def fetch(url):
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != ALLOWED_HOST:
        fail(f"refusing non-GLEIF URL {url!r}")
    req = urllib.request.Request(url, headers={"User-Agent": "knolo-gleif-pack"})
    with urllib.request.urlopen(req, timeout=300) as resp:
        return resp.read()


def publish_file(publish, key):
    try:
        entry = publish[key]["full_file"]["csv"]
        url, count, cdf = entry["url"], entry["record_count"], entry["cdf_version"]
    except (KeyError, TypeError) as exc:
        fail(f"publish schema changed: missing {key}.full_file.csv fields ({exc})")
    if not isinstance(count, int) or count <= 0:
        fail(f"publish schema changed: {key} record_count={count!r}")
    if not str(cdf).startswith(key.upper().replace("LEI2", "LEI") + "_"):
        fail(f"publish schema changed: {key} cdf_version={cdf!r}")
    return url, count, cdf


def rows(zip_bytes, required_columns, label):
    try:
        archive = zipfile.ZipFile(io.BytesIO(zip_bytes))
    except zipfile.BadZipFile:
        fail(f"{label} download is not a zip archive")
    names = [n for n in archive.namelist() if n.lower().endswith(".csv")]
    if len(names) != 1:
        fail(f"{label} zip must contain exactly one CSV, found {archive.namelist()}")
    with archive.open(names[0]) as f:
        reader = csv.reader(io.TextIOWrapper(f, encoding="utf-8", newline=""))
        header = next(reader, None)
        if not header:
            fail(f"{label} CSV has no header row")
        index = {name: i for i, name in enumerate(header)}
        missing = [c for c in required_columns if c not in index]
        if missing:
            fail(f"{label} CSV schema changed, missing columns {missing}")
        count = 0
        for row in reader:
            if len(row) != len(header):
                fail(f"{label} CSV row {count + 2} has {len(row)} fields, "
                     f"header has {len(header)}")
            count += 1
            yield index, row
    return count


def lei_checksum_valid(lei):
    if len(lei) != 20 or not re.fullmatch(r"[0-9A-Z]{20}", lei):
        return False
    digits = "".join(str(int(ch, 36)) if ch.isalpha() else ch for ch in lei)
    return int(digits) % 97 == 1


def dump_gz_tmp(path, records):
    tmp = path + ".tmp"
    raw = "\n".join(
        json.dumps(r, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
        for r in records
    ) + "\n"
    with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=9) as f:
        f.write(raw)
    digest = hashlib.sha256(open(tmp, "rb").read()).hexdigest()
    return tmp, digest, os.path.getsize(tmp)


def count_by(records, key):
    counter = collections.Counter((r.get(key) or "NULL") for r in records)
    return dict(sorted(counter.items(), key=lambda kv: (-kv[1], kv[0])))


def main():
    publish = json.loads(fetch(LATEST)).get("data")
    if not isinstance(publish, dict) or "publish_date" not in publish:
        fail("publish schema changed: no data.publish_date")
    lei2_url, lei2_count, lei2_cdf = publish_file(publish, "lei2")
    rr_url, rr_count, rr_cdf = publish_file(publish, "rr")
    print("publish", publish["publish_date"], "lei2", lei2_count, "rr", rr_count)
    rr_zip = fetch(rr_url)
    lei2_zip = fetch(lei2_url)

    edges, nodes, edge_keys = [], set(), set()
    rr_seen = 0
    for index, row in rows(rr_zip, EDGE_FIELDS.values(), "rr"):
        rr_seen += 1
        edge = {k: row[index[col]] for k, col in EDGE_FIELDS.items()}
        if not re.fullmatch(r"[0-9A-Z]{20}", edge["c"]) or \
                not re.fullmatch(r"[0-9A-Z]{20}", edge["p"]):
            fail(f"rr row {rr_seen + 1} has malformed endpoint LEI")
        key = (edge["c"], edge["p"], edge["t"])
        if key in edge_keys:
            fail(f"duplicate relationship key {key}")
        edge_keys.add(key)
        edges.append(edge)
        nodes.add(edge["c"])
        nodes.add(edge["p"])
    if rr_seen != rr_count:
        fail(f"rr record count mismatch: publish says {rr_count}, CSV has {rr_seen}")

    entities, sole = {}, set()
    lei2_seen = 0
    for index, row in rows(lei2_zip, ENTITY_FIELDS.values(), "lei2"):
        lei2_seen += 1
        lei = row[index["LEI"]]
        if lei not in nodes:
            continue
        if lei in entities or lei in sole:
            fail(f"duplicate LEI in lei2 graph subset: {lei}")
        if row[index["Entity.EntityCategory"]] == "SOLE_PROPRIETOR":
            sole.add(lei)
            continue
        entity = {}
        for key, column in ENTITY_FIELDS.items():
            value = row[index[column]].strip()
            if value:
                entity[key] = value
        for key in ("created", "renewal", "initial"):
            if key in entity:
                entity[key] = entity[key][:10]
        if entity.get("legal_city") == entity.get("hq_city") and \
                entity.get("legal_cc") == entity.get("hq_cc"):
            entity.pop("legal_city", None)
            entity.pop("legal_cc", None)
        entities[lei] = entity
    if lei2_seen != lei2_count:
        fail(f"lei2 record count mismatch: publish says {lei2_count}, "
             f"CSV has {lei2_seen}")
    if not entities or not edges:
        fail("empty graph after extraction; refusing to overwrite snapshot")

    missing = nodes - set(entities) - sole
    kept_edges = [e for e in edges if e["c"] in entities and e["p"] in entities]
    if not kept_edges:
        fail("no relationships survive cleaning; refusing to overwrite snapshot")
    entity_list = [entities[k] for k in sorted(entities)]
    edge_list = sorted(kept_edges, key=lambda e: (e["t"], e["c"], e["p"]))
    connected = set()
    for e in edge_list:
        connected.add(e["c"])
        connected.add(e["p"])
    isolated = len(entity_list) - len(connected)
    invalid = [e["lei"] for e in entity_list if not lei_checksum_valid(e["lei"])]
    children = collections.Counter(e["p"] for e in edge_list)
    print(f"entities {len(entity_list)} edges {len(edge_list)} "
          f"sole excluded {len(sole)} missing {len(missing)} "
          f"edges dropped {len(edges) - len(kept_edges)} "
          f"isolated {isolated} lei checksum invalid {len(invalid)}")

    entities_path = os.path.join(DATA, "entities.jsonl.gz")
    edges_path = os.path.join(DATA, "edges.jsonl.gz")
    entities_tmp, entities_sha, entities_bytes = dump_gz_tmp(entities_path, entity_list)
    edges_tmp, edges_sha, edges_bytes = dump_gz_tmp(edges_path, edge_list)

    manifest_path = os.path.join(DATA, "manifest.json")
    manifest = json.load(open(manifest_path))
    manifest.update({
        "snapshotDate": publish["publish_date"][:10],
        "publishDate": publish["publish_date"],
        "lei2File": lei2_url.rsplit("/", 1)[-1],
        "lei2CdfVersion": lei2_cdf,
        "lei2RecordCount": lei2_count,
        "lei2ZipSha256": hashlib.sha256(lei2_zip).hexdigest(),
        "rrFile": rr_url.rsplit("/", 1)[-1],
        "rrCdfVersion": rr_cdf,
        "rrRecordCount": rr_count,
        "rrZipSha256": hashlib.sha256(rr_zip).hexdigest(),
        "entityCount": len(entity_list),
        "edgeCount": len(edge_list),
        "totalRecords": len(entity_list) + len(edge_list),
        "isolatedEntities": isolated,
        "isolatedNote": (
            f"{isolated} of the {len(entity_list)} entities have no remaining "
            "relationship in the snapshot because cleaning dropped every "
            "relationship touching them (excluded sole-proprietor or missing "
            "endpoint). They are kept and declared here rather than silently "
            "dropped; build.mjs derives this count from the snapshot and "
            "refuses drift."
        ),
        "entitiesGzSha256": entities_sha,
        "edgesGzSha256": edges_sha,
        "entitiesGzBytes": entities_bytes,
        "edgesGzBytes": edges_bytes,
        "excluded": {
            "soleProprietorNodes": len(sole),
            "nodesMissingInLevel1": len(missing),
            "edgesDropped": len(edges) - len(kept_edges),
        },
        "leiChecksumInvalid": len(invalid),
        "leiChecksumNote": (
            "Entities failing the ISO 17442 mod-97 check in the source data "
            f"are kept and flagged here rather than silently dropped: {invalid}"
            if invalid else
            "Every entity LEI passes the ISO 17442 mod-97 check."
        ),
        "stats": {
            "by_category": count_by(entity_list, "cat"),
            "by_entity_status": count_by(entity_list, "estatus"),
            "by_reg_status": count_by(entity_list, "rstatus"),
            "by_edge_type": count_by(edge_list, "t"),
            "by_edge_status": count_by(edge_list, "s"),
            "by_validation": count_by(entity_list, "valid"),
            "jurisdictions": len({e.get("juris") for e in entity_list}),
            "top_jurisdictions": [
                [k, v] for k, v in
                collections.Counter(e.get("juris") for e in entity_list)
                .most_common(20)
            ],
            "with_successor": sum(1 for e in entity_list if e.get("successor")),
            "with_children": len(children),
            "max_children": max(children.values()),
            "lapsed_or_retired": sum(
                1 for e in entity_list
                if e.get("rstatus") in ("LAPSED", "RETIRED", "ANNULLED", "DUPLICATE")
            ),
        },
    })
    manifest_tmp = manifest_path + ".tmp"
    with open(manifest_tmp, "w") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")

    # All validation passed: move into place.
    os.replace(entities_tmp, entities_path)
    os.replace(edges_tmp, edges_path)
    os.replace(manifest_tmp, manifest_path)
    print("manifest updated; rerun name_collision_audit.py, build.mjs, "
          "update README pins, then verify.mjs")


if __name__ == "__main__":
    main()
