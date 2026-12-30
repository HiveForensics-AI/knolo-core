# Gloo Gateway Envoy Control Plane, Kubernetes Gateway API, ExtAuth & RateLimit Policies Knowledge Pack

Original Apache-2.0 engineering runbook covering Gloo Gateway xDS snapshot validation, RouteOption/VirtualHostOption policies, fail-closed ExtAuth, and Envoy upgrades.

## Included Skills
- `gateway-api-and-validation-webhook` - Gateway API Routes & Strict xDS Validation Webhooks
- `extauth-oidc-and-ratelimit-descriptors` - Fail-Closed ExtAuth OIDC/OPA & Distributed Rate-Limit Descriptors
- `upstream-mtls-outlier-and-canary-upgrades` - Upstream Outlier Detection, TLS Verification & Safe Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f59aab206be093ba6bd245630db213fe8585fc7ef179dcd2ab0a73071664c3ad`)
- Verified `stateRoot`: `sha256-8dd662dc79dd85b2756234b8a8ac58b405ce747f3c292324033202e54eb95be0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gloo-gateway-envoy-extauth-ratelimit-pack/build.mjs
node examples/gloo-gateway-envoy-extauth-ratelimit-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
