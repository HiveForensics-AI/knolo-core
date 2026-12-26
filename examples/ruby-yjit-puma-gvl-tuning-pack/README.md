# Ruby YJIT Memory Budgets, Puma Thread/Worker Sizing & GVL Contention Diagnostics Knowledge Pack

Production Ruby runtime engineering for YJIT memory sizing, Puma clustered worker/thread ratios, GVL stall measurement, and jemalloc fragmentation control.

## Included Skills
- `ruby-puma-threads-workers-and-gvl` - Puma Worker vs Thread Ratios, GVL Contention & nakayoshi_fork Preloading
- `ruby-yjit-memory-and-jemalloc` - YJIT --yjit-exec-mem-size Caps, Warmup & jemalloc Fragmentation Control
- `ruby-timeouts-and-gc-compaction` - Explicit Socket Timeouts, GC.compact Before Fork & Slow-Client Buffering

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1293bd41dab4398f36df2a3a5ce9ba3ad5eb414d9cc30d209bcf109bd1db70d2`)
- Verified `stateRoot`: `sha256-fb75b3ebcbb152bb19ec91f22f94e4fdf2634a7a59fd7f9ea3fc269ffc60cb3e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ruby-yjit-puma-gvl-tuning-pack/build.mjs
node examples/ruby-yjit-puma-gvl-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
