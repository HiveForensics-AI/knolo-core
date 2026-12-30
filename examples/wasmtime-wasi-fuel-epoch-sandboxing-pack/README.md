# Bytecode Alliance Wasmtime WASI Sandboxing, Fuel/Epoch CPU Interruption & Memory Guardrails Knowledge Pack

Original Apache-2.0 engineering runbook covering Wasmtime deterministic CPU fuel/epoch interruption, StoreLimiter memory caps, precompiled module caching, and WASI preopens.

## Included Skills
- `epoch-interruption-and-fuel-budgets` - Wasmtime Epoch Interruption & Deterministic CPU Fuel Caps
- `store-limiter-and-wasi-least-privilege` - StoreLimiter Memory Caps & Minimal WASI Capability Grants
- `precompiled-modules-and-pooling-allocator` - AOT Module Reuse & Pooling Allocator Microsecond Startup

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2bb22c3b4e2498e1c06875f35b715d8db761893942e6ff3bdc87e75d390202bf`)
- Verified `stateRoot`: `sha256-c90d8aa31f874ef645b0cf2d6887e2886220e2a704392e24d2911da993c95082`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/wasmtime-wasi-fuel-epoch-sandboxing-pack/build.mjs
node examples/wasmtime-wasi-fuel-epoch-sandboxing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
