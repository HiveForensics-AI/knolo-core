---
name: go-race-detector-sync-pool
description: Running go test -race in CI, avoiding map concurrent writes, and resetting buffers safely before sync.Pool.Put.
---

# Go Race Detector Gates, RWMutex Safety & sync.Pool Reuse Rules

## Concurrency Correctness
- Gate every PR with `go test -race ./...`; Go maps crash the entire process with unrecoverable fatal error on concurrent read/write.
- When using sync.Pool for bytes.Buffer or slices, reset length and drop oversized buffers above a cap (e.g., > 64 KiB) before Put so a single huge payload never pins megabytes permanently in the pool.
