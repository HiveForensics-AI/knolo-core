# Keycloak Production OIDC Realm Hardening, Infinispan HA & Token Lifetimes Pack

Original Apache-2.0 engineering runbook covering Keycloak Quarkus production builds, PKCE enforcement, Infinispan JDBC_PING clustering, and zero-downtime upgrades.

## Included Skills
- `oidc-pkce-and-token-lifetime-hardening` - OIDC PKCE Enforcement & Short Access Token Lifetimes
- `infinispan-clustering-and-realm-iac` - Quarkus Optimized Builds & Infinispan Distributed Caching

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 634f4421ca675c6b65ce2ca8d89de4503f4675441ea8847e4c13861ab80194e9`)
- Verified `stateRoot`: `sha256-e78b81f001406f5ec1b69f3baf1d1d824d553a2f57b2a3284e4cfbb8686ebd0a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/keycloak-oidc-realm-infinispan-cluster-pack/build.mjs
node examples/keycloak-oidc-realm-infinispan-cluster-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
