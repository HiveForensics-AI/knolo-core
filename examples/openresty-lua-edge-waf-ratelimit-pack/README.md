# OpenResty LuaJIT Edge Proxy, Shared-Dict Rate Limiting, Cosockets & Worker Memory Hygiene Knowledge Pack

Original Apache-2.0 engineering runbook covering OpenResty lua_shared_dict atomic counters, non-blocking cosocket pooling, dynamic balancer_by_lua, and LuaJIT GC/NYI tuning.

## Included Skills
- `shared-dict-ratelimit-and-mlcache-stampede` - Atomic lua_shared_dict Rate Limiting & L1/L2 mlcache Hygiene
- `cosocket-keepalive-and-blocking-call-avoidance` - Non-Blocking Cosocket Keepalive Pools & Event-Loop Safety
- `luajit-ffi-jit-compilation-and-regex-cache` - LuaJIT Hot-Path Optimization & PCRE Regex Caching

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 37b1edab5181d7504fa4f3c65f1278c278ac9067a3ecaa348d780b1e925e422e`)
- Verified `stateRoot`: `sha256-cb3c540c89372522477f25a4e16db36190e059540fe485edf30ebadb4cdffd88`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/openresty-lua-edge-waf-ratelimit-pack/build.mjs
node examples/openresty-lua-edge-waf-ratelimit-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
