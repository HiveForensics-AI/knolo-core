# Cloudflare Wrangler Workers Environments, D1 Migrations, KV/R2 Bindings & Miniflare Local Parity Knowledge Pack

Original Apache-2.0 engineering runbook covering Wrangler wrangler.toml/jsonc environment isolation, D1 schema migrations, compatibility_date pinning, and Miniflare tests.

## Included Skills
- `environment-isolation-and-compatibility-date` - Pinned compatibility_date & Non-Inherited Environment Bindings
- `d1-migrations-and-miniflare-vitest` - Versioned D1 Schema Migrations & Workerd/Miniflare Testing
- `gradual-deployments-and-tail-observability` - Gradual Version Rollouts & Sub-Second Rollback Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 375288f30dc75cf64741842493871596c40dd00866b56fa43359298b7a8bdec8`)
- Verified `stateRoot`: `sha256-5148d79c817dca9bda9e33c8ebf0d3c320ecdf3c206808587d31016903d95c90`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/wrangler-cloudflare-workers-d1-kv-pack/build.mjs
node examples/wrangler-cloudflare-workers-d1-kv-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
