#!/usr/bin/env python3
"""Collect and pin the Offense->Defense->Control Closure Graph snapshot.

Sources (all official, versioned, hash-pinned in data/manifest.json):
  - CTID Mappings Explorer (Apache-2.0): KEV -> ATT&CK exploitation
    technique mappings (attack-16.1, kev-07.28.2025) and NIST SP 800-53
    Rev.5 -> ATT&CK control mappings (attack-16.1).
  - MITRE D3FEND ontology 1.7.0 (MIT) + per-technique countermeasure
    inference via the official D3FEND API
    (https://d3fend.mitre.org/api/offensive-technique/attack/<id>.json),
    cached under .cache/d3fend-api/. Countermeasure links are inferred
    through shared digital artifacts, exactly as D3FEND defines them;
    they are labeled inferred, never hand-asserted.
  - NIST SP 800-53 Rev.5 OSCAL catalog (U.S. public domain).
  - MITRE ATT&CK for ICS STIX (technique names/tactics slice).
  - MITRE ATLAS 2026.12 (Apache-2.0) AI-threat module (counts + IDs/names).
  - The pinned CISA ICS exploitation graph snapshot from the sibling pack
    (candidate techniques via CWE->CAPEC), read from --ics-snapshot.

No personal data is collected. CIS Controls are deliberately excluded:
CC BY-NC-ND 4.0 is incompatible with a redistributable Apache-2.0 pack.

Usage:
  python3 tools/build_snapshot.py [--cache-dir .cache] [--out-dir data]
      [--ics-snapshot PATH] [--workers 4] [--skip-d3fend-api]

The heavy step is the D3FEND API sweep over every technique in the union
(608 technique IDs at preparation time) plus the exhaustive closure
computation; run it on the lab machine (see RUNBOOK-LAB.md). Re-runs reuse
the API cache, so refresh only fetches new technique IDs.
"""
import argparse
import concurrent.futures
import hashlib
import json
import os
import re
import sys
import urllib.request
from collections import Counter, defaultdict
from datetime import date

SOURCES = {
    "kev-attack-mappings.json": (
        "https://raw.githubusercontent.com/center-for-threat-informed-defense/"
        "mappings-explorer/main/mappings/kev/attack-16.1/kev-07.28.2025/"
        "enterprise/kev-07.28.2025_attack-16.1-enterprise.json",
        "CTID Mappings Explorer, Apache-2.0; ATT&CK 16.1, KEV 2025-07-28",
    ),
    "nist-attack-mappings.json": (
        "https://raw.githubusercontent.com/center-for-threat-informed-defense/"
        "mappings-explorer/main/mappings/nist_800_53/attack-16.1/"
        "nist_800_53-rev5/enterprise/"
        "nist_800_53-rev5_attack-16.1-enterprise.json",
        "CTID Mappings Explorer, Apache-2.0; ATT&CK 16.1, NIST SP 800-53 Rev.5",
    ),
    "d3fend.owl": (
        "https://d3fend.mitre.org/ontologies/d3fend.owl",
        "MITRE D3FEND ontology 1.7.0, MIT license (see NOTICE.md)",
    ),
    "nist-800-53.json": (
        "https://raw.githubusercontent.com/usnistgov/oscal-content/main/"
        "nist.gov/SP800-53/rev5/json/NIST_SP-800-53_rev5_catalog.json",
        "NIST SP 800-53 Rev.5 OSCAL catalog, U.S. public domain",
    ),
    "ics-attack.json": (
        "https://raw.githubusercontent.com/mitre-attack/attack-stix-data/"
        "master/ics-attack/ics-attack.json",
        "MITRE ATT&CK for ICS STIX, MITRE terms with attribution",
    ),
    "atlas.yaml": (
        "https://raw.githubusercontent.com/mitre-atlas/atlas-data/main/"
        "dist/v6/ATLAS-2026.12.yaml",
        "MITRE ATLAS 2026.12, Apache-2.0",
    ),
}
UA = {"User-Agent": "knolo-defense-closure-pack (research; contact via GitHub KNVCLOUD)"}


def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def fetch(url, dest, timeout=300):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return open(dest, "rb").read()
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = r.read()
    with open(dest, "wb") as f:
        f.write(data)
    return data


def fetch_d3fend(tech_id, cache_dir):
    dest = os.path.join(cache_dir, "d3fend-api", f"{tech_id}.json")
    if os.path.exists(dest):
        return tech_id, json.load(open(dest))
    url = f"https://d3fend.mitre.org/api/offensive-technique/attack/{tech_id}.json"
    req = urllib.request.Request(url, headers=UA)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            data = json.loads(r.read())
    except Exception as e:  # recorded, never silently dropped
        return tech_id, {"error": str(e)}
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, "w") as f:
        json.dump(data, f)
    return tech_id, data


def parse_d3fend_bindings(payload):
    """Return {(def_id, def_label, tactic_label)} from one API payload."""
    out = set()
    bindings = (
        payload.get("off_to_def", {}).get("results", {}).get("bindings", [])
        if isinstance(payload, dict)
        else []
    )
    for b in bindings:
        if "def_tech_id" not in b:
            continue
        out.add(
            (
                b["def_tech_id"]["value"],
                b.get("def_tech_label", {}).get("value", ""),
                b.get("def_tactic_label", {}).get("value", ""),
            )
        )
    return out


def normalize_control_id(raw_id):
    """OSCAL writes ac-2 / ac-2.1; CTID writes AC-02. Canonical form is
    the CTID spelling (upper-case family, zero-padded control number) so
    catalog names join onto mapped controls instead of missing."""
    parts = raw_id.strip().upper().split(".")
    head = parts[0]
    if "-" in head:
        family, number = head.rsplit("-", 1)
        if number.isdigit():
            head = f"{family}-{int(number):02d}"
    return ".".join([head, *parts[1:]])


def parse_nist_catalog(raw):
    catalog = json.loads(raw)["catalog"]
    controls = {}

    def walk(group, family):
        for ctl in group.get("controls", []):
            controls[normalize_control_id(ctl["id"])] = {
                "name": ctl.get("title", ""),
                "family": family,
            }
            for enh in ctl.get("controls", []):
                controls[normalize_control_id(enh["id"])] = {
                    "name": enh.get("title", ""),
                    "family": family,
                }
        for sub in group.get("groups", []):
            walk(sub, sub.get("title", family))

    for fam in catalog.get("groups", []):
        walk(fam, fam.get("title", ""))
    return controls


def parse_atlas(raw):
    """Minimal line parser: IDs + names only, no YAML dependency."""
    text = raw.decode("utf-8", "replace")
    sections = {}
    current = None
    for line in text.splitlines():
        m = re.match(r"^(tactics|techniques|mitigations|case-studies):\s*$", line)
        if m:
            current = m.group(1)
            sections[current] = {}
            continue
        if re.match(r"^[a-z][a-z-]*:\s*$", line):
            current = None
            continue
        if current:
            m = re.match(r"^  (AML\.[A-Z]+\d+(?:\.\d+)?):\s*$", line)
            if m:
                sections[current][m.group(1)] = ""
                continue
            m = re.match(r"^    name:\s*(.+)$", line)
            if m and sections[current]:
                last = next(reversed(sections[current]))
                if not sections[current][last]:
                    sections[current][last] = m.group(1).strip().strip("'\"")
    return sections


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache-dir", default=".cache")
    ap.add_argument("--out-dir", default="data")
    ap.add_argument("--ics-snapshot", default=None,
                    help="path to sibling ICS pack snapshot JSON (optional)")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--skip-d3fend-api", action="store_true",
                    help="offline dry-run: no countermeasure inference")
    args = ap.parse_args()
    os.makedirs(args.cache_dir, exist_ok=True)
    os.makedirs(args.out_dir, exist_ok=True)

    raw, source_meta = {}, {}
    for name, (url, license_note) in SOURCES.items():
        data = fetch(url, os.path.join(args.cache_dir, name))
        raw[name] = data
        source_meta[name] = {
            "url": url,
            "license": license_note,
            "bytes": len(data),
            "sha256": sha256_bytes(data),
        }
        print(f"{name}: {len(data)} bytes sha256={source_meta[name]['sha256'][:16]}...")

    kev_maps = json.loads(raw["kev-attack-mappings.json"])["mapping_objects"]
    nist_maps = json.loads(raw["nist-attack-mappings.json"])["mapping_objects"]
    nist_catalog = parse_nist_catalog(raw["nist-800-53.json"])
    atlas = parse_atlas(raw["atlas.yaml"])

    techniques = {}

    def tech(tid, name=""):
        t = techniques.setdefault(
            tid,
            {"name": name, "kevCves": set(), "nistControls": set(),
             "d3fend": set(), "icsCandidate": False, "mappingTypes": set()},
        )
        if name and not t["name"]:
            t["name"] = name
        return t

    kev_cve_techniques = defaultdict(set)
    for m in kev_maps:
        t = tech(m["attack_object_id"], m.get("attack_object_name", ""))
        t["kevCves"].add(m["capability_id"])
        kev_cve_techniques[m["capability_id"]].add(m["attack_object_id"])

    control_techniques = defaultdict(set)
    non_mappable = []
    for m in nist_maps:
        if m.get("status") == "non_mappable" or not m.get("capability_id"):
            non_mappable.append(m["attack_object_id"])
            tech(m["attack_object_id"], m.get("attack_object_name", ""))
            continue
        cid = normalize_control_id(m["capability_id"])
        t = tech(m["attack_object_id"], m.get("attack_object_name", ""))
        t["nistControls"].add(cid)
        if m.get("mapping_type"):
            t["mappingTypes"].add(m["mapping_type"])
        control_techniques[cid].add(m["attack_object_id"])

    ics_stats = {}
    if args.ics_snapshot and os.path.exists(args.ics_snapshot):
        ics = json.load(open(args.ics_snapshot))
        for tid, info in ics.get("attack", {}).items():
            t = tech(tid, info.get("name", ""))
            t["icsCandidate"] = True
        ics_stats = {
            "icsCandidateTechniques": len(ics.get("attack", {})),
            "icsEntries": ics.get("stats", {}).get("entries"),
            "icsDistinctCves": ics.get("stats", {}).get("distinctCves"),
        }

    # D3FEND countermeasure inference sweep (the heavy step; lab).
    countermeasures = {}
    d3fend_errors = {}
    if not args.skip_d3fend_api:
        ids = sorted(techniques)
        print(f"D3FEND API sweep: {len(ids)} techniques, {args.workers} workers")
        with concurrent.futures.ThreadPoolExecutor(args.workers) as ex:
            for tid, payload in ex.map(
                lambda i: fetch_d3fend(i, args.cache_dir), ids
            ):
                if isinstance(payload, dict) and payload.get("error"):
                    d3fend_errors[tid] = payload["error"]
                    continue
                for def_id, label, tactic in parse_d3fend_bindings(payload):
                    techniques[tid]["d3fend"].add(def_id)
                    cm = countermeasures.setdefault(
                        def_id, {"name": label, "tactic": tactic, "techniques": set()}
                    )
                    cm["techniques"].add(tid)
                    if label and not cm["name"]:
                        cm["name"] = label
                    if tactic and not cm["tactic"]:
                        cm["tactic"] = tactic

    # Exhaustive closure + gap analysis (computed, never asserted).
    def closure(t):
        return {
            "countermeasures": len(t["d3fend"]),
            "controls": len(t["nistControls"]),
            "kevCves": len(t["kevCves"]),
        }

    gaps = {
        "techniquesWithoutCountermeasure": sorted(
            tid for tid, t in techniques.items() if not t["d3fend"]
        ),
        "techniquesWithoutControl": sorted(
            tid for tid, t in techniques.items() if not t["nistControls"]
        ),
        "kevTechniquesWithoutCountermeasure": sorted(
            tid for tid, t in techniques.items()
            if t["kevCves"] and not t["d3fend"]
        ),
        "kevTechniquesWithoutControl": sorted(
            tid for tid, t in techniques.items()
            if t["kevCves"] and not t["nistControls"]
        ),
        "nonMappableTechniques": sorted(set(non_mappable)),
    }
    control_coverage = Counter()
    for cid, tids in control_techniques.items():
        control_coverage[cid] = len(
            {cve for tid in tids for cve in techniques[tid]["kevCves"]}
        )

    snapshot = {
        "snapshotDate": date.today().isoformat(),
        "sources": source_meta,
        "stats": {
            "techniques": len(techniques),
            "kevMappings": sum(len(tids) for tids in kev_cve_techniques.values()),
            "kevCvesMapped": len(kev_cve_techniques),
            "nistMappings": sum(len(tids) for tids in control_techniques.values()),
            "nistControlsMapped": len(control_techniques),
            "nistCatalogControls": len(nist_catalog),
            "countermeasures": len(countermeasures),
            "d3fendEdges": sum(len(t["d3fend"]) for t in techniques.values()),
            "d3fendErrors": len(d3fend_errors),
            "atlas": {k: len(v) for k, v in atlas.items()},
            **ics_stats,
        },
        "techniques": {
            tid: {
                "name": t["name"],
                "kevCves": sorted(t["kevCves"]),
                "nistControls": sorted(t["nistControls"]),
                "d3fend": sorted(t["d3fend"]),
                "icsCandidate": t["icsCandidate"],
                "mappingTypes": sorted(t["mappingTypes"]),
                "closure": closure(t),
            }
            for tid, t in sorted(techniques.items())
        },
        "countermeasures": {
            cid: {"name": c["name"], "tactic": c["tactic"],
                  "techniques": sorted(c["techniques"])}
            for cid, c in sorted(countermeasures.items())
        },
        "controls": {
            cid: {
                "name": nist_catalog.get(cid, {}).get("name", ""),
                "family": nist_catalog.get(cid, {}).get("family", ""),
                "techniques": sorted(tids),
                "kevCvesCovered": control_coverage[cid],
            }
            for cid, tids in sorted(control_techniques.items())
        },
        "kevCveTechniques": {
            cve: sorted(tids) for cve, tids in sorted(kev_cve_techniques.items())
        },
        "atlas": atlas,
        "gaps": gaps,
        "d3fendErrors": d3fend_errors,
    }
    blob = json.dumps(snapshot, separators=(",", ":"), sort_keys=True).encode()
    snap_path = os.path.join(args.out_dir, "defense-closure-snapshot.json")
    with open(snap_path, "wb") as f:
        f.write(blob)
    manifest = {
        "snapshotDate": snapshot["snapshotDate"],
        "snapshotSha256": sha256_bytes(blob),
        "snapshotBytes": len(blob),
        "stats": snapshot["stats"],
        "sources": source_meta,
        "techniqueFields": ["name", "kevCves", "nistControls", "d3fend",
                            "icsCandidate", "mappingTypes", "closure"],
        "privacy": "No personal data. Framework IDs/names/relations only; "
                   "CIS Controls excluded (CC BY-NC-ND 4.0).",
    }
    manifest_path = os.path.join(args.out_dir, "manifest.json")
    if os.path.exists(manifest_path):
        try:
            previous = json.load(open(manifest_path))
        except Exception:
            previous = {}
        # The GPU entity-linkage table is pinned separately; regenerating
        # the snapshot must not silently drop its pin.
        if previous.get("entityLinkage"):
            manifest["entityLinkage"] = previous["entityLinkage"]
    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)
    print(json.dumps(snapshot["stats"], indent=2))
    print(f"snapshot {len(blob)} bytes sha256={manifest['snapshotSha256']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
