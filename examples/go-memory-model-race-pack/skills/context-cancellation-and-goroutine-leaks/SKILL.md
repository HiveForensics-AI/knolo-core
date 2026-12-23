# Preventing Goroutine Leaks and Channel Deadlocks

Go does NOT garbage-collect a goroutine blocked forever on a channel send or receive — leaked goroutines pin all stack-referenced buffers and connections in RAM until OOM.

## Leak-proof channel and context patterns

- Always call `defer cancel()` immediately after `ctx, cancel := context.WithTimeout(...)` or `WithCancel(...)` to release timer and parent-tree references promptly.
- When a worker goroutine sends a single result back to a caller that may exit early on `ctx.Done()`, either size the result channel to buffer `1` (`make(chan Result, 1)`) OR select on BOTH `ch <- res` and `<-ctx.Done()` so the worker never blocks forever after the caller abandons the wait.
- Use `golang.org/x/sync/errgroup` (`errgroup.WithContext(ctx)`) for structured fan-out/fan-in with bounded concurrency (`g.SetLimit(n)`) and automatic cancellation on first error.
- Never `close(ch)` from the receiver side or concurrently from multiple senders; close strictly from the single owning sender (or after a `WaitGroup` confirms all senders exited).
