# HashiCorp Vault Secrets Operator (VSO) Kubernetes Sync, Dynamic Leases & Rollout Restarts Knowledge Pack

Original Apache-2.0 engineering runbook covering VSO VaultConnection/VaultAuth CRDs, VaultStaticSecret/VaultDynamicSecret lease renewal, and namespace tenant isolation.

## Included Skills
- `vaultconnection-vaultauth-and-namespace-isolation` - Per-Namespace VaultAuth Scoping & TLS Verification
- `dynamic-secret-leases-and-rollout-targets` - Dynamic Lease Renewal & Graceful Rollout-Restart Triggers
- `client-cache-persistence-and-metrics` - Encrypted Client Cache Persistence & Lease-Failure Alerting

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 515990f746ee2a714f640e629882f3d8d3cdce734685aeac56470d166a32ecad`)
- Verified `stateRoot`: `sha256-eec8aa03e578470d787a4cfa3d30fea58860dee758dbf47cfd5905fe03ea01bf`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vault-secrets-operator-kubernetes-sync-pack/build.mjs
node examples/vault-secrets-operator-kubernetes-sync-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
