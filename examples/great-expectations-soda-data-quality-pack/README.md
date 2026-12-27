# Data Quality Contracts with Soda & Great Expectations: Freshness, Schema & Circuit Breakers Knowledge Pack

Data observability and testing patterns for SodaCL/Great Expectations freshness and volume checks, WAP publish circuit breakers, and quarantine routing.

## Included Skills
- `data-quality-circuit-breakers-and-wap` - Write-Audit-Publish (WAP) Circuit Breakers, Blocking vs Warning Checks & Quarantine
- `data-quality-freshness-volume-and-referential` - Freshness SLAs, Row-Count Anomaly Bands & Cross-Table Referential Integrity
- `data-quality-ownership-and-contract-gitops` - Versioned YAML Data Contracts, Producer Ownership & Alert Routing Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e90fb1ea7f7cb395cb3d607fa7f595a56c34b1817d5335d46fd8888a2182e17f`)
- Verified `stateRoot`: `sha256-20d13859ac1f8cb1637fbceb227935f9590bb464e2c7d2b89ee88448a2a44fb9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/great-expectations-soda-data-quality-pack/build.mjs
node examples/great-expectations-soda-data-quality-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
