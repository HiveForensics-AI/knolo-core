---
name: go-goroutine-leak-channels
description: Eliminating blocked sender goroutines with ctx.Done() selects, buffered result channels, and errgroup.SetLimit.
---

# Go GoroutineLeakGuard, Select-Done Channels & Bounded Errgroup

## GoroutineLeakGuard Patterns
- Every spawned goroutine must have a clear exit condition: wrap channel sends/receives in `select { case ch <- v: case <-ctx.Done(): return }` or use a capacity-1 buffered channel for single-shot results so early caller cancellation never leaks blocked goroutines.
- Bound fan-out concurrency with errgroup.Group.SetLimit(n) and assert zero leaked goroutines in unit tests using go.uber.org/goleak (GoroutineLeakGuard).
