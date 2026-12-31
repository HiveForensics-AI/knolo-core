# Sensu Go Event-Driven Monitoring Pipelines, Embedded Etcd HA, Asset Digest Pinning & Remediation Handlers Pack

Original Apache-2.0 engineering runbook covering Sensu Go 3-node etcd clustering, Bonsai asset SHA-512 pinning, event filters/silencing, and mTLS agent transport.

## Included Skills
- `etcd-ha-cluster-and-mtls-agent-transport` - Sensu Go 3-Node Etcd HA & mTLS Agent Transport
- `sha512-pinned-assets-and-secret-providers` - SHA-512 Pinned Runtime Assets & External Secret Providers
- `fatigue-check-filters-and-pipeline-routing` - Fatigue-Check Filters & Declarative Event Pipelines

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: af894849000e928786df32c98d910e4c74aa6b9ea5c0c4fc7cb44b9a52aa9104`)
- Verified `stateRoot`: `sha256-f1c5eb7dcd2b68b4752cc4ef226a9c78c2d85069f59561571265f3950cec8716`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sensu-go-observability-pipeline-etcd-checks-pack/build.mjs
node examples/sensu-go-observability-pipeline-etcd-checks-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
