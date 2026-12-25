# Rust Tokio Async Cancellation Safety, Blocking Isolation & Backpressure Knowledge Pack

Apache-2.0 Rust systems reference pack for Tokio select! cancellation safety, spawn_blocking isolation, bounded mpsc channels, and graceful shutdown.

## Included Skills
- `tokio-cancellation-select-safety` - Tokio select! CancellationSafety & Drop-Safe Future State
- `tokio-blocking-mutex-isolation` - Tokio Runtime Worker Isolation, spawn_blocking & Lock Discipline
- `tokio-backpressure-graceful-shutdown` - Tokio Bounded Channels, Semaphore Concurrency & TaskTracker Shutdown

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 368f79b6b1c0f709d6bd1f4a0fdc720544ff6a164a1c27ae044cba999b46dce1`)
- Verified `stateRoot`: `sha256-b15102cba1cc2945c5f819b4ff665bbca982a8c0fbd1edcbbd9848efca4c284c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rust-tokio-async-cancellation-pack/build.mjs
node examples/rust-tokio-async-cancellation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
