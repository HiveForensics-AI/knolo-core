#!/usr/bin/env python3
"""Refresh the pinned GLEIF snapshot from the latest Golden Copy publish.

Downloads the official GLEIF Golden Copy Level 1 (lei2) and Level 2 (rr)
CSV files (CC0 1.0), extracts the complete Level 2 relationship graph with
a strict field whitelist, excludes sole proprietors (natural persons),
and rewrites data/entities.jsonl.gz, data/edges.jsonl.gz and the counts
and hashes in data/manifest.json. After refreshing, rerun
tools/name_collision_audit.py, then build.mjs, update the README pins,
and run verify.mjs.

Usage: python3 examples/gleif-lei-ownership-pack/tools/build_snapshot.py
"""
import csv
import gzip
import hashlib
import io
import json
import os
import re
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
LATEST = "https://goldencopy.gleif.org/api/v2/golden-copies/publishes/latest"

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


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "knolo-gleif-pack"})
    with urllib.request.urlopen(req, timeout=300) as resp:
        return resp.read()


def rows(zip_bytes):
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as z:
        with z.open(z.namelist()[0]) as f:
            reader = csv.reader(io.TextIOWrapper(f, encoding="utf-8", newline=""))
            header = next(reader)
            index = {name: i for i, name in enumerate(header)}
            for row in reader:
                yield index, row


def lei_checksum_valid(lei):
    if len(lei) != 20 or not re.fullmatch(r"[0-9A-Z]{20}", lei):
        return False
    digits = "".join(str(int(ch, 36)) if ch.isalpha() else ch for ch in lei)
    return int(digits) % 97 == 1


def dump_gz(path, records):
    raw = "\n".join(
        json.dumps(r, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
        for r in records
    ) + "\n"
    with gzip.open(path, "wt", encoding="utf-8", compresslevel=9) as f:
        f.write(raw)
    return hashlib.sha256(open(path, "rb").read()).hexdigest(), os.path.getsize(path)


def main():
    publish = json.loads(fetch(LATEST))["data"]
    lei2 = publish["lei2"]["full_file"]["csv"]
    rr = publish["rr"]["full_file"]["csv"]
    print("publish", publish["publish_date"], "lei2", lei2["record_count"],
          "rr", rr["record_count"])
    rr_zip = fetch(rr["url"])
    lei2_zip = fetch(lei2["url"])

    edges, nodes = [], set()
    for index, row in rows(rr_zip):
        edge = {
            "c": row[index["Relationship.StartNode.NodeID"]],
            "p": row[index["Relationship.EndNode.NodeID"]],
            "t": row[index["Relationship.RelationshipType"]],
            "s": row[index["Relationship.RelationshipStatus"]],
            "v": row[index["Registration.ValidationSources"]],
            "rs": row[index["Registration.RegistrationStatus"]],
        }
        edges.append(edge)
        nodes.add(edge["c"])
        nodes.add(edge["p"])

    entities, sole = {}, set()
    for index, row in rows(lei2_zip):
        lei = row[index["LEI"]]
        if lei not in nodes:
            continue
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

    missing = nodes - set(entities) - sole
    kept_edges = [e for e in edges if e["c"] in entities and e["p"] in entities]
    entity_list = [entities[k] for k in sorted(entities)]
    edge_list = sorted(kept_edges, key=lambda e: (e["t"], e["c"], e["p"]))
    invalid = [e["lei"] for e in entity_list if not lei_checksum_valid(e["lei"])]
    print(f"entities {len(entity_list)} edges {len(edge_list)} "
          f"sole excluded {len(sole)} missing {len(missing)} "
          f"edges dropped {len(edges) - len(kept_edges)} "
          f"lei checksum invalid {len(invalid)}")

    entities_sha, entities_bytes = dump_gz(
        os.path.join(DATA, "entities.jsonl.gz"), entity_list)
    edges_sha, edges_bytes = dump_gz(
        os.path.join(DATA, "edges.jsonl.gz"), edge_list)

    manifest_path = os.path.join(DATA, "manifest.json")
    manifest = json.load(open(manifest_path))
    manifest.update({
        "snapshotDate": publish["publish_date"][:10],
        "publishDate": publish["publish_date"],
        "lei2File": lei2["url"].rsplit("/", 1)[-1],
        "lei2CdfVersion": lei2["cdf_version"],
        "lei2RecordCount": lei2["record_count"],
        "lei2ZipSha256": hashlib.sha256(lei2_zip).hexdigest(),
        "rrFile": rr["url"].rsplit("/", 1)[-1],
        "rrCdfVersion": rr["cdf_version"],
        "rrRecordCount": rr["record_count"],
        "rrZipSha256": hashlib.sha256(rr_zip).hexdigest(),
        "entityCount": len(entity_list),
        "edgeCount": len(edge_list),
        "totalRecords": len(entity_list) + len(edge_list),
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
    })
    json.dump(manifest, open(manifest_path, "w"), indent=2)
    print("manifest updated; rerun name_collision_audit.py, build.mjs, "
          "update README pins, then verify.mjs")


if __name__ == "__main__":
    main()
