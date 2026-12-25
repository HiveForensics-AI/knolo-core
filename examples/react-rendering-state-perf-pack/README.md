# React Rendering Performance, Concurrency & State Architecture Knowledge Pack

Original Apache-2.0 engineering runbook covering React reconciliation waterfalls, useTransition/useDeferredValue responsiveness, effect cleanup races, and virtualization.

## Included Skills
- `render-isolation-and-key-stability` - React Reconciliation, Component Composition & Key Stability
- `effect-race-conditions-and-abort` - useEffect Fetch Cancellation, Stale Closures & Derived State
- `concurrent-transitions-and-virtualization` - useTransition Responsiveness, List Virtualization & INP Budgets

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 96bb74031e8a57133bc171b38fd805a04d30d4f6444d4baaa56581b0e66627a0`)
- Verified `stateRoot`: `sha256-a98c6e1b64d683ead2906ce95a607cd25f8cb084e58eaa33ce5162414638f1c3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/react-rendering-state-perf-pack/build.mjs
node examples/react-rendering-state-perf-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
