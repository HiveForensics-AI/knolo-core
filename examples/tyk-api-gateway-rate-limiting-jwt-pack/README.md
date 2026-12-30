# Tyk Open-Source API Gateway Redis Rate Limiting, JWT/OIDC Auth & Versioned API Definitions Knowledge Pack

Original Apache-2.0 engineering runbook covering Tyk stateless gateway scaling over HA Redis, OAS declarative API definitions, tiered quota policies, and circuit breakers.

## Included Skills
- `declarative-oas-apis-and-policies` - Declarative Tyk OAS Definitions & GitOps Security Policies
- `redis-ha-rate-limiting-and-circuit-breakers` - Distributed Redis Rate Limiting & Upstream Circuit Breakers
- `jwt-jwks-caching-and-hot-reloads` - JWKS Token Verification & Zero-Drop Hot Reload Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 69a4d479b97214d6470fb5d9264b69da9f760125117ac2a6ed9410fe5642e39d`)
- Verified `stateRoot`: `sha256-b88cd39ea6377bdf46485fe85a799670a2145b9de0c24903c51d6e0bee7d1fcc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/tyk-api-gateway-rate-limiting-jwt-pack/build.mjs
node examples/tyk-api-gateway-rate-limiting-jwt-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
