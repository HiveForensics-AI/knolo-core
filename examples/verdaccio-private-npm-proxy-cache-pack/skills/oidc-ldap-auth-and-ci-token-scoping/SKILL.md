---
name: oidc-ldap-auth-and-ci-token-scoping
description: Integrate Verdaccio with corporate LDAP/OIDC auth and issue read-only CI install tokens separately from publish.
---
# Scoped CI Read-Only Tokens & Publish-Only Release Pipelines

## Operational Guidance
- Separate read-only CI install credentials from publish-capable release credentials in Verdaccio so PR test runners can pull internal '@myorg/*' packages without holding rights to publish poisoned versions.
- Run Verdaccio behind TLS reverse proxies with X-Forwarded-Proto headers set cleanly so generated tarball download URLs always resolve to HTTPS.
