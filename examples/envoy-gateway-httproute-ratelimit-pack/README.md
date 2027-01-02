# Envoy Gateway API HTTPRoute Delegation, BackendTrafficPolicy & Global Rate Limits Knowledge Pack

Kubernetes Gateway API operations using Envoy Gateway for role-oriented Gateway/HTTPRoute separation, ReferenceGrant cross-namespace safety, and BackendTrafficPolicy.

## Included Skills
- `envoy-gateway-role-separation-and-grants` - Gateway vs HTTPRoute Role Separation, AllowedRoutes & Explicit ReferenceGrants
- `envoy-gateway-traffic-policies-and-ratelimit` - BackendTrafficPolicy Timeouts, Circuit Breakers & Redis Global Rate Limiting
- `envoy-gateway-envoyproxy-ha-and-telemetry` - EnvoyProxy HPA/PDB Sizing, Access Logs & Gateway Status Conditions Monitoring

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 81f76476ddbcfa00646f9536052f17241b9ae7c3ee98b4d4d4f91083f75b6067`)
- Verified `stateRoot`: `sha256-d28d6aa1b13989c88f57fc4ce0189648d57a1a7a540079251176ca379af240c4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/envoy-gateway-httproute-ratelimit-pack/build.mjs
node examples/envoy-gateway-httproute-ratelimit-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
