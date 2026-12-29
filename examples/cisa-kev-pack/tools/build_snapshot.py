#!/usr/bin/env python3
"""Reproduce data/kev-snapshot.json + data/manifest.json from the official
CISA Known Exploited Vulnerabilities (KEV) feed.

The committed snapshot is canonical and the pack build is offline; this
script is only needed to refresh the snapshot to a newer catalog release.
It downloads the official JSON feed and the official JSON schema from the
CISA kev-data mirror, validates the feed against the schema (when the
`jsonschema` package is available; structural checks always run), keeps
only the whitelisted catalog fields, and writes a deterministic snapshot
(vulnerabilities sorted by dateAdded descending, then cveID) plus a
manifest pinning the snapshot SHA-256.

Usage:
    python3 tools/build_snapshot.py [--from-file FEED.json]
"""

import argparse
import hashlib
import json
import sys
import urllib.request
from datetime import date
from pathlib import Path

FEED_URL = (
    "https://www.cisa.gov/sites/default/files/feeds/"
    "known_exploited_vulnerabilities.json"
)
SCHEMA_URL = (
    "https://raw.githubusercontent.com/cisagov/kev-data/develop/"
    "known_exploited_vulnerabilities_schema.json"
)
USER_AGENT = "KnoloKEVPack research@example.com"

# Catalog fields kept in the snapshot, in canonical order. The KEV catalog
# carries no personal data; this whitelist exists so a future upstream field
# cannot silently enter the pack.
FIELDS = [
    "cveID",
    "vendorProject",
    "product",
    "vulnerabilityName",
    "dateAdded",
    "shortDescription",
    "requiredAction",
    "dueDate",
    "knownRansomwareCampaignUse",
    "forensicTriage",
    "notes",
    "cwes",
]


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def structural_checks(catalog):
    errors = []
    for key in ("catalogVersion", "dateReleased", "count", "vulnerabilities"):
        if key not in catalog:
            errors.append(f"missing top-level key: {key}")
    vulns = catalog.get("vulnerabilities", [])
    if catalog.get("count") != len(vulns):
        errors.append(
            f"count mismatch: header {catalog.get('count')}, "
            f"actual {len(vulns)}"
        )
    seen = set()
    for entry in vulns:
        for field in FIELDS[:8]:
            if not entry.get(field):
                errors.append(f"{entry.get('cveID', '?')}: empty {field}")
        if entry.get("cveID") in seen:
            errors.append(f"duplicate cveID: {entry.get('cveID')}")
        seen.add(entry.get("cveID"))
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--from-file",
        help="validate and snapshot a local feed file instead of downloading",
    )
    args = parser.parse_args()

    here = Path(__file__).resolve().parent.parent
    data_dir = here / "data"
    data_dir.mkdir(parents=True, exist_ok=True)

    raw = Path(args.from_file).read_bytes() if args.from_file else fetch(FEED_URL)
    catalog = json.loads(raw)

    try:
        import jsonschema

        schema = json.loads(fetch(SCHEMA_URL))
        jsonschema.validate(catalog, schema)
        print("official schema validation: OK")
    except ImportError:
        print("jsonschema not installed; running structural checks only")

    errors = structural_checks(catalog)
    if errors:
        for error in errors[:20]:
            print(f"ERROR: {error}", file=sys.stderr)
        return 1

    vulnerabilities = [
        {field: entry.get(field, [] if field == "cwes" else "") for field in FIELDS}
        for entry in catalog["vulnerabilities"]
    ]
    vulnerabilities.sort(key=lambda e: e["cveID"])
    vulnerabilities.sort(key=lambda e: e["dateAdded"], reverse=True)

    snapshot = {
        "title": catalog.get(
            "title", "CISA Catalog of Known Exploited Vulnerabilities"
        ),
        "catalogVersion": catalog["catalogVersion"],
        "dateReleased": catalog["dateReleased"],
        "count": len(vulnerabilities),
        "vulnerabilities": vulnerabilities,
    }
    snapshot_bytes = (
        json.dumps(snapshot, indent=2, ensure_ascii=False) + "\n"
    ).encode("utf-8")
    snapshot_path = data_dir / "kev-snapshot.json"
    snapshot_path.write_bytes(snapshot_bytes)
    snapshot_sha256 = hashlib.sha256(snapshot_bytes).hexdigest()

    manifest = {
        "snapshotDate": date.today().isoformat(),
        "catalogVersion": catalog["catalogVersion"],
        "dateReleased": catalog["dateReleased"],
        "rowCount": len(vulnerabilities),
        "snapshotSha256": snapshot_sha256,
        "sourceUrl": FEED_URL,
        "schemaUrl": SCHEMA_URL,
        "sourceLicense": "CC0-1.0",
        "fields": FIELDS,
        "privacy": (
            "Vulnerability catalog fields only; the KEV catalog contains no "
            "personal data."
        ),
    }
    (data_dir / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    print(
        f"snapshot: {len(vulnerabilities)} vulnerabilities, "
        f"catalog {catalog['catalogVersion']}, sha256 {snapshot_sha256}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
