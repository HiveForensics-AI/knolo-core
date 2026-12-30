# Cloudflare workerd Open-Source V8 Isolate Runtime, Cap'n Proto Configs & Subrequest Sandboxing Knowledge Pack

Original Apache-2.0 engineering runbook covering self-hosted workerd Cap'n Proto service graphs, explicit external-network allowlists, compatibility flags, and isolate limits.

## Included Skills
- `capnp-service-bindings-and-egress-isolation` - Cap'n Proto Service Graphs & Zero-Ambient Egress Sandboxing
- `compatibility-dates-and-nodejs-compat` - Pinned Compatibility Dates & Minimal Compatibility Flags
- `cpu-memory-limits-and-graceful-reloads` - Isolate Resource Watchdogs & Production Reverse-Proxy Fronting

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b28d0e39d65ebaf03fcfeec7275fcc0e7e351ac91538678ba5cef3a2641a65dd`)
- Verified `stateRoot`: `sha256-83a8a9863f9c6d1f3e889ef603d0212bc013e4ef7159fabe583233fade065f24`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/workerd-v8-isolate-capnp-edge-pack/build.mjs
node examples/workerd-v8-isolate-capnp-edge-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
