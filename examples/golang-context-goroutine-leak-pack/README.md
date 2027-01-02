# Go Context Propagation, Goroutine Leak Prevention & Sync Safety Knowledge Pack

Apache-2.0 Go backend engineering pack for context cancellation trees, goroutine/channel leak audits, errgroup concurrency bounds, and race-detector CI gates.

## Included Skills
- `go-context-cancellation-timeouts` - Go Context Propagation, Defer Cancel & Outbound HTTP Deadlines
- `go-goroutine-leak-channels` - Go GoroutineLeakGuard, Select-Done Channels & Bounded Errgroup
- `go-race-detector-sync-pool` - Go Race Detector Gates, RWMutex Safety & sync.Pool Reuse Rules

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b769850a2db9a6ee53bc572b856448cac09b906a2190e689981b307d28d25dcf`)
- Verified `stateRoot`: `sha256-aebe2012987bca3b8c00d3bbccbab0a74cd37b477017755bc9e38869b9621af3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/golang-context-goroutine-leak-pack/build.mjs
node examples/golang-context-goroutine-leak-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
