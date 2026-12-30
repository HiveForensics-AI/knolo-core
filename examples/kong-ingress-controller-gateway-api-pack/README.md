# Kong Ingress Controller Kubernetes Gateway API, DB-Less Declarative Config & Rate-Limit Plugins Knowledge Pack

Original Apache-2.0 engineering runbook covering Kong DB-less CRD reconciliation, KongPlugin rate-limiting/JWT scopes, Gateway API HTTPRoutes, and worker memory tuning.

## Included Skills
- `dbless-crd-reconciliation-and-gateway-api` - DB-Less Kong Gateway API Reconciliation & Zero-DB Ops
- `scoped-plugins-and-redis-rate-limiting` - Scoped KongPlugins & Multi-Replica Redis Rate Limiting
- `proxy-graceful-drain-and-status-metrics` - Upstream Active Health Checks & Bounded Prometheus Metrics

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9017ace12dd7ab60685cf26f802cea42b88814d938fa7fbd3f65454b7ab279fd`)
- Verified `stateRoot`: `sha256-b4a544f32cc0f11b0cc6799131d019c963382d9f4795753f447956bb5569bfb2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kong-ingress-controller-gateway-api-pack/build.mjs
node examples/kong-ingress-controller-gateway-api-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
