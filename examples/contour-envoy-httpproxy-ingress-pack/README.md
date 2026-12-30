# Project Contour Envoy xDS Control Plane, HTTPProxy Inclusion & TLS Passthrough Knowledge Pack

Original Apache-2.0 engineering runbook covering Contour Envoy xDS snapshot reconciliation, multi-team HTTPProxy delegation, and upstream mTLS/rate-limit guardrails.

## Included Skills
- `httpproxy-delegation-and-root-namespaces` - Multi-Team HTTPProxy Delegation & Root Namespace Isolation
- `envoy-xds-connection-and-draining` - xDS Snapshot Stability & Zero-Drop Envoy Pod Draining
- `upstream-tls-validation-and-circuit-breakers` - Upstream TLS Validation & Per-Route Circuit-Breaker Policies

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f5daf79f0d37a5758b3a31dfd31cc6f8f1bd8e05aca92f50e08deeecd752b8e6`)
- Verified `stateRoot`: `sha256-fe43207665c6e234ee3466c10d8ae3150002f991e38ed02f9b5a052467b4ace7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/contour-envoy-httpproxy-ingress-pack/build.mjs
node examples/contour-envoy-httpproxy-ingress-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
