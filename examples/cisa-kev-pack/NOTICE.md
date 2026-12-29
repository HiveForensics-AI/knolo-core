# Notice

This example pack is licensed under Apache-2.0 (see `LICENSE`).

Data provenance:

- Source: the official CISA Known Exploited Vulnerabilities (KEV) JSON
  feed, published by the U.S. Cybersecurity and Infrastructure Security
  Agency at
  `https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json`.
  The catalog is a U.S. government work released under CC0 1.0 (see the
  `cisagov/kev-data` mirror). Snapshot: catalog version 2026.12.28,
  released 2026-12-28, collected 2026-12-29, validated against the
  official JSON schema at collection time.
- Fields kept are exactly the catalog fields recorded in
  `data/manifest.json`: CVE ID, vendor/project, product, vulnerability
  name, date added, short description, required action, due date, known
  ransomware campaign use, forensic triage flag, notes, and CWE codes.
  `verify.mjs` fails if the snapshot fields drift from that whitelist.

The catalog contains no personal data. No endorsement by CISA or DHS is
implied. Due dates are U.S. federal remediation deadlines, not legal
deadlines for other organizations, and catalog inclusion is a
prioritization signal, not a severity score.
