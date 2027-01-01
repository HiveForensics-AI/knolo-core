# CNCF Envoy Proxy Circuit Breaking, Outlier Detection & xDS Control Plane Pack

Original Apache-2.0 engineering runbook covering Envoy cluster circuit_breakers, passive outlier_detection, retry budgets, and overload_manager memory caps.

## Included Skills
- `circuit-breakers-and-retry-budgets` - Circuit Breakers, Retry Budgets & Passive Outlier Ejection
- `overload-manager-and-drain-sequence` - Overload Manager Heap Guardrails & Graceful Drain Sequence

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: eb7ec22a787d2a60812c574afa3e5701623d2f0eb8a2bf7616355d3e08687eee`)
- Verified `stateRoot`: `sha256-354a84a477d40b1e96803228715fe921b53201692a00e4044ee5fb7c53e25caa`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/envoy-proxy-circuit-breaking-xds-outlier-pack/build.mjs
node examples/envoy-proxy-circuit-breaking-xds-outlier-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
