# Apache Ignite Distributed Compute & Data Grid, Native Persistence WAL, Baseline & SQL Pack

Original Apache-2.0 engineering runbook covering Apache Ignite Data Regions, WAL/checkpointing NVMe tuning, Baseline Topology governance, and affinity collocation.

## Included Skills
- `data-regions-wal-and-checkpoint-tuning` - Off-Heap Data Regions, WAL Isolation & Checkpointing
- `baseline-topology-and-affinity-collocation` - Baseline Topology Governance & Affinity Key Collocation
- `control-sh-diagnostics-and-tls-auth` - control.sh Operations, Thin-Client TLS & Snapshots

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 98db3f37f0e36c47295e2e08702ce9db1d89a408184eb2af35af5e5a0529a5d6`)
- Verified `stateRoot`: `sha256-4ac0a387a60aaac937242f91539046c512a91da76deb2bb00aa608080fa87e54`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-ignite-in-memory-native-persistence-pack/build.mjs
node examples/apache-ignite-in-memory-native-persistence-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
