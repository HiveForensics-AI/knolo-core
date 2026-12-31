# Gravitational Teleport Zero-Trust SSH, Kubernetes & Database Short-Lived Certificate Access Knowledge Pack

Original Apache-2.0 engineering runbook covering Teleport short-lived X.509/SSH certificates, RBAC label selectors, JIT access requests, and tamper-evident session recording.

## Included Skills
- `short-lived-certificates-and-oidc-sso` - Short-Lived Teleport Certificates, OIDC SSO & Per-Session MFA
- `label-based-rbac-and-jit-access-requests` - Dynamic Label RBAC & Just-In-Time Access Requests
- `proxy-recording-and-audit-log-shipping` - Proxy-Mode Session Recording & Immutable Audit Export

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d237e2548611ce03cf90b70235f11e545ddb45e869f8bb065cbd3208cc8c2c72`)
- Verified `stateRoot`: `sha256-7ea315250c9a09461941ae14571fcfb2918eebf395ce91d69d1d083e8091730a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/teleport-zero-trust-ssh-k8s-db-access-pack/build.mjs
node examples/teleport-zero-trust-ssh-k8s-db-access-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
