# Doppler Secrets Management, Service Tokens, Kubernetes Operator Sync & Fallback Caching Knowledge Pack

Original Apache-2.0 engineering runbook covering Doppler branch-config inheritance, scoped read-only service tokens, Kubernetes DopplerSecret syncing, and offline encrypted cache.

## Included Skills
- `config-inheritance-and-scoped-service-tokens` - Doppler Config Inheritance & Scoped Service-Token Hygiene
- `kubernetes-operator-and-rollout-reloads` - Doppler Kubernetes Operator Sync & Graceful Pod Reloads
- `encrypted-fallback-cache-and-audit-logs` - Resilient Encrypted Fallback Caching & Webhook Audit Trails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 784733011e072c6fbaf8d3817677290ed35ce52f093479cb04fa057c1c20e2a8`)
- Verified `stateRoot`: `sha256-b04c176f36765d535e3c5b7646a96427ad905b18cc24e6dad046211dfa458615`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/doppler-secrets-sync-kubernetes-operator-pack/build.mjs
node examples/doppler-secrets-sync-kubernetes-operator-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
