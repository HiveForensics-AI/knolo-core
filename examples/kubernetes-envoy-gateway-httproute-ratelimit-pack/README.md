# CNCF Envoy Gateway (Gateway API), HTTPRoute Traffic Splitting, SecurityPolicy & RateLimit Pack

Original Apache-2.0 engineering runbook covering Gateway API HTTPRoute/ReferenceGrant, Envoy Gateway BackendTrafficPolicy retries/circuit-breakers, and OIDC/JWT SecurityPolicy.

## Included Skills
- `gateway-api-httproute-and-referencegrant` - Gateway API HTTPRoute, Weighted Canaries & ReferenceGrant
- `backend-traffic-policy-and-rate-limits` - BackendTrafficPolicy Circuit Breakers, Retries & Rate Limits
- `security-policy-jwt-oidc-and-metrics` - SecurityPolicy JWT/OIDC Auth & Envoy Proxy Observability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bb32ead312158de883aac5af98e2a1942013f263f443087c2c9b6c78e1ad2507`)
- Verified `stateRoot`: `sha256-976174f4b42bb6fa6d50f27890f88d6bcdbb7d243b450c6d9dba654724e225c3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubernetes-envoy-gateway-httproute-ratelimit-pack/build.mjs
node examples/kubernetes-envoy-gateway-httproute-ratelimit-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
