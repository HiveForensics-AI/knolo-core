# Cube (cube.dev) Semantic Layer, Cube Store Pre-Aggregations, Multi-Tenant Security Context & SQL API Pack

Original Apache-2.0 engineering runbook covering Cube data modeling, Cube Store partitioned pre-aggregations, securityContext tenant isolation, and refresh-worker scaling.

## Included Skills
- `partitioned-preaggregations-and-refresh-keys` - Partitioned Pre-Aggregations & Watermark Refresh Keys
- `multi-tenant-security-context-and-query-rewrite` - Mandatory Multi-Tenant queryRewrite & Context Isolation
- `separating-api-refresh-worker-and-cubestore` - Production Topology: API, Refresh Worker & Cube Store Separation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8a44c2c4ffbfe77cffd99545e8ac16b17db036da9b18d10928a2942186d6a554`)
- Verified `stateRoot`: `sha256-aae667b89e98eba5b486d236abf3ffca75e01efe2e3a132bffa6baef2655adb0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cube-dev-semantic-layer-preaggregations-pack/build.mjs
node examples/cube-dev-semantic-layer-preaggregations-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
