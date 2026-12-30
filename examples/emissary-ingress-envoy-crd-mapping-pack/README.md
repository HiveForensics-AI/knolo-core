# CNCF Emissary-ingress Envoy Mapping CRDs, AuthService ExtAuthz & RateLimitService Knowledge Pack

Original Apache-2.0 engineering runbook covering Emissary-ingress Listener/Host/Mapping CRDs, gRPC AuthService fail-closed policies, RateLimitService labels, and canary weights.

## Included Skills
- `listener-host-and-mapping-scoping` - Declarative Listener/Host/Mapping Scoping & TLS Hygiene
- `extauthz-authservice-and-ratelimitservice` - Fail-Closed AuthService ExtAuthz & Edge Rate Limiting
- `canary-weights-and-diagnostics-lockdown` - Weighted Mapping Canaries & Diagnostics Endpoint Hardening

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 84954b45c93e21821fbb4a7b559dcca8a48ac4624783c4d8a1ae5578bb3376d9`)
- Verified `stateRoot`: `sha256-7a891a19a3adc9e1bde002f174dabeaa2504aa39d9e4c13fcd14f8c01bd373bb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/emissary-ingress-envoy-crd-mapping-pack/build.mjs
node examples/emissary-ingress-envoy-crd-mapping-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
