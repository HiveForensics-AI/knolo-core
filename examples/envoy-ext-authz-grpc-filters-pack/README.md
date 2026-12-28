# Envoy ext_authz gRPC Filters, Timeout Fail-Open/Closed Policies & Header Mutation Knowledge Pack

Edge authentication filter engineering for Envoy Proxy gRPC ext_authz services, failure_mode_allow fail-closed defaults, body-buffering bounds, and trusted header clearing.

## Included Skills
- `envoy-ext-authz-grpc-and-fail-closed` - gRPC Over HTTP ext_authz, failure_mode_allow=false & Tight Timeout Budgets
- `envoy-ext-authz-header-clearing-and-body-caps` - Clearing Client-Spoofed Headers, Bounding with_request_body & Safe Mutation
- `envoy-ext-authz-metrics-and-bypass-routes` - Per-Route Filter Disabling, Dynamic Metadata Sharing & ext_authz Latency Alerts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 77e5fab771aa19443b2614a803fd580c7e6bd39738284a2bcda5b8ef899ec5cc`)
- Verified `stateRoot`: `sha256-8581ad3813484ccf5e8e7600be45ade3ad8d1b9aba7b63e965fca2cbe5c82e61`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/envoy-ext-authz-grpc-filters-pack/build.mjs
node examples/envoy-ext-authz-grpc-filters-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
