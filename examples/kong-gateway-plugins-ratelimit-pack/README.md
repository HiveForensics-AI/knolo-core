# Kong API Gateway DB-less decK GitOps, Redis Rate-Limiting & Plugin Ordering Knowledge Pack

API gateway operations for Kong declarative DB-less/Hybrid mode with decK, cluster-wide Redis rate limiting, JWT/OIDC auth plugins, and upstream health checks.

## Included Skills
- `kong-dbless-deck-and-hybrid-mode` - DB-less / Hybrid Mode Architecture, decK GitOps Diffs & Admin API Isolation
- `kong-redis-ratelimit-and-plugin-priority` - Cluster-Wide Redis Rate Limiting, Plugin Execution Priority & Fault Tolerance
- `kong-upstreams-healthchecks-and-keepalive` - Active/Passive Upstream Health Checks, Connection Keepalive & Prometheus Metrics

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 893ff5c8b44836bb750aee9d4a435c3f6fc761984208dbb0620f0fb029969746`)
- Verified `stateRoot`: `sha256-fe1b850cdbb65d7d77bb96ccaf22799431b3c0d1a01188f375da10f1d9dc1134`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kong-gateway-plugins-ratelimit-pack/build.mjs
node examples/kong-gateway-plugins-ratelimit-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
