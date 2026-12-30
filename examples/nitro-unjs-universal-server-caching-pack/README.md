# UnJS Nitro Universal Server Engine, Storage Drivers, SWR Caching & Preset Deployment Knowledge Pack

Original Apache-2.0 engineering runbook covering Nitro routeRules SWR/ISR caching, unstorage Redis/KV adapters, graceful shutdown hooks, and multi-runtime preset builds.

## Included Skills
- `route-rules-swr-and-cache-invalidation` - Nitro routeRules SWR Caching & Tenant-Safe Cache Keys
- `unstorage-drivers-and-runtime-config` - Unstorage Production Drivers & Zero-Bake runtimeConfig
- `preset-portability-and-shutdown-hooks` - Multi-Runtime Preset Parity & Graceful Shutdown Hooks

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a3b35e0f9ef5cf0f3f2b5d11ffa2e3608f9263320e8728062bbdbeca647b19cc`)
- Verified `stateRoot`: `sha256-fc3716b69b5bd69ac1ca159798c4216f56f3ba854c7a0c66f2c6cd82c098bf9f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nitro-unjs-universal-server-caching-pack/build.mjs
node examples/nitro-unjs-universal-server-caching-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
