# Verdaccio Private npm Registry, Scoped Upstream Uplinks & Supply-Chain Cache Isolation Knowledge Pack

Original Apache-2.0 engineering runbook covering Verdaccio scoped package proxy rules preventing dependency confusion, S3/persistent tarball caches, and JWT/OIDC auth.

## Included Skills
- `scoped-packages-and-dependency-confusion-defense` - Preventing Dependency Confusion via Strict Package Uplink Rules
- `uplink-caching-and-s3-storage-plugins` - Resilient CI Proxy Caching & Persistent Tarball Storage
- `oidc-ldap-auth-and-ci-token-scoping` - Scoped CI Read-Only Tokens & Publish-Only Release Pipelines

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2a0c383d2a180e983551525dc712ba9dbd0ca9ffa46e02b229eed4dda1332b9a`)
- Verified `stateRoot`: `sha256-0f09261cd0d0e499311cc3fa8c45ba3520a8c637d8d41e996475e3625a3fa22f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/verdaccio-private-npm-proxy-cache-pack/build.mjs
node examples/verdaccio-private-npm-proxy-cache-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
