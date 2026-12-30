# OpenBao Integrated Raft Storage, Auto-Unseal KMS & Dynamic Secrets Lease Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering OpenBao Raft autopilot quorum hygiene, Transit/KMS auto-unseal recovery, and dynamic database/PKI lease bounding.

## Included Skills
- `raft-quorum-and-snapshot-verification` - OpenBao Raft Quorum Hygiene & Automated Snapshot Drills
- `kms-autounseal-and-recovery-keys` - Auto-Unseal Security Boundaries & Dual Audit Devices
- `dynamic-leases-and-short-lived-tokens` - Lease Explosion Prevention & Dynamic Secret Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bba5b8ba3c801c990e5c042c572c10f1e6483f8c8d070c8f0ad69d3ca53be065`)
- Verified `stateRoot`: `sha256-c94519f645815fbf10bd36a39fd06998dc176eb3c7feb8813fe92bb73d8a051e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/openbao-raft-autounseal-namespaces-pack/build.mjs
node examples/openbao-raft-autounseal-namespaces-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
