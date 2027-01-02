# Notice — provenance, licenses, and data boundary

Pack code and original compilation: Apache-2.0 (see `LICENSE`).
Framework data remains under its owners' terms; IDs, names, and
relations only — no full catalog texts are reproduced.

- **CTID Mappings Explorer** (Center for Threat-Informed Defense):
  KEV→ATT&CK and NIST SP 800-53 Rev.5→ATT&CK mappings, Apache-2.0.
  https://github.com/center-for-threat-informed-defense/mappings-explorer
- **MITRE D3FEND**: ontology 1.7.0 under MIT license as declared in the
  ontology (`dcterms:license`); countermeasure links via the official
  D3FEND API, inferred through shared digital artifacts as D3FEND
  defines them. MITRE D3FEND™ is a trademark of The MITRE Corporation;
  no endorsement implied. https://d3fend.mitre.org
- **MITRE ATT&CK®**: technique IDs/names under MITRE's terms of use with
  attribution; ATT&CK is a registered trademark of The MITRE
  Corporation; no endorsement implied. https://attack.mitre.org
- **MITRE ATLAS**: 2026.12 data, Apache-2.0, Copyright MITRE.
  https://github.com/mitre-atlas/atlas-data
- **NIST SP 800-53 Rev.5**: U.S. government work, public domain in the
  United States; OSCAL catalog via usnistgov/oscal-content.
- **CISA KEV / ICS advisories**: U.S. government works (KEV CC0 1.0),
  via the sibling packs' pinned snapshots.

Deliberately excluded: **CIS Controls** (CC BY-NC-ND 4.0 — non-commercial,
no-derivatives; incompatible with a redistributable Apache-2.0 pack) and
**NVD bulk data** (snapshot would be huge and fast-staling; consume via
the NVD API with its non-endorsement notice instead).

Privacy: no personal data is collected; the snapshot carries framework
IDs/names/relations and CVE IDs only. `verify.mjs` enforces the field
whitelist, closure-edge integrity, and absence of contact/credential
patterns on every run.

Semantic limits: countermeasure links are inference, control coverage is
not effectiveness, ICS techniques are candidates, and gaps mean "no
mapping in these pinned sources", not "no defense exists".
