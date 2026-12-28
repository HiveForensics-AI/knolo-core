# Confluent Cloud Dedicated CKU Sizing, PrivateLink Networking & Cluster Linking DR Knowledge Pack

Managed Kafka enterprise operations on Confluent Cloud covering Basic/Standard/Dedicated tier selection, CKU headroom math, Cluster Linking DR, and RBAC service accounts.

## Included Skills
- `confluent-cloud-cku-and-tier-selection` - Tier Selection (Standard vs Freight vs Dedicated CKU) & CKU Partition/Throughput Limits
- `confluent-cloud-cluster-linking-and-dr` - Offset-Preserving Cluster Linking for Multi-Region DR, Consumer Offset Sync & Failover Drills
- `confluent-cloud-rbac-service-accounts-and-privatelink` - Per-App Service Accounts, Scoped RBAC/ACLs, PrivateLink & Terraform Provider

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 21ff94f90f593f53bfa0f2d65cff6b3ecaa007678278c9ad48adc084fbe21653`)
- Verified `stateRoot`: `sha256-45492b14698a9a76e86347e038d1a4dd5c58046fa8f172265aa265dc130ef646`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/confluent-cloud-cluster-linking-cku-pack/build.mjs
node examples/confluent-cloud-cluster-linking-cku-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
