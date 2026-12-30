# MISP Threat Intelligence Sharing, Warninglists False-Positive Defense, Sync Filters & PyMISP Automation Knowledge Pack

Original Apache-2.0 engineering runbook covering MISP warninglist enforcement, TLP/sharing-group governance, STIX/TAXII & SIEM feed export, and MySQL/Redis hardening.

## Included Skills
- `warninglists-and-ids-flag-hygiene` - MISP Warninglists & Decay Scoring Against False-Positive Blocks
- `tlp-taxonomies-and-sync-filtering` - TLP Governance & Scoped Inter-Org Sync Filters
- `workers-mysql-tuning-and-feed-pruning` - Background Worker Scaling & Correlation Engine Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8b422bc2414517e7438e78cdee6fde7c400fc9bb797f70c3377369e8afc95089`)
- Verified `stateRoot`: `sha256-ae72a8363dfb82a40487309cda2ccda236fb7f8f9be7ab13080fb5ebefda43d3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/misp-threat-intelligence-feeds-taxii-pack/build.mjs
node examples/misp-threat-intelligence-feeds-taxii-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
