# CNCF Distribution OCI Container Registry, S3 Storage, Pull-Through Cache, Token Auth & Garbage Collection Pack

Original Apache-2.0 engineering runbook covering CNCF Distribution v3 OCI artifacts, read-only maintenance GC windows, JWT token auth, and pull-through mirror caching.

## Included Skills
- `safe-readonly-garbage-collection-windows` - Safe Read-Only Registry Garbage Collection Windows
- `s3-redirect-caching-and-pull-through-proxy` - S3 Presigned Redirects & Pull-Through Registry Mirroring
- `jwt-token-auth-and-http-secret-pinning` - Multi-Replica HTTP Secret Pinning & Scoped Token Auth

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 624cfaa9eb579d2824f77aa796a39542ecc86cd276a7decfd5587b32d3767e04`)
- Verified `stateRoot`: `sha256-e9450dcb8d4dba178c3d6d33e73ec2a28e87a32366fbdfeed75df85f337223ff`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cncf-distribution-oci-registry-gc-mirror-pack/build.mjs
node examples/cncf-distribution-oci-registry-gc-mirror-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
