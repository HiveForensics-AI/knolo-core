# Apache APISIX Ingress Controller Declarative ApisixRoute CRDs, Traffic Splitting & Plugin Pipelines Knowledge Pack

Original Apache-2.0 engineering runbook covering Apache APISIX Ingress Controller standalone/etcd modes, ApisixRoute canary weights, limit-req/jwt-auth plugins, and TLS SNI.

## Included Skills
- `apisixroute-and-gateway-api-declarative-sync` - Declarative ApisixRoute CRDs & Etcd-Free Standalone Sync
- `canary-splits-and-edge-plugin-guardrails` - Progressive Traffic-Split Canaries & Distributed Edge Plugins
- `upstream-checks-and-prometheus-observability` - Upstream Health Checks & Low-Cardinality Edge Observability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7a9d01ef4946d797c8f14323d98b185a4dff684c2cfec58b8c790f4789639137`)
- Verified `stateRoot`: `sha256-6063d1788c575151d54cc7a58876dd31b9c5c8b6cfd48e28ef9b2ffee76e3fae`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apisix-ingress-controller-routes-plugins-pack/build.mjs
node examples/apisix-ingress-controller-routes-plugins-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
