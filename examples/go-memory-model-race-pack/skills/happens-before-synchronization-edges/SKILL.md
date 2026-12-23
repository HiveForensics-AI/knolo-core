# Go Memory Model Happens-Before Edges

In Go, concurrent unsynchronized memory accesses where at least one is a write constitute a data race with NO safe benign races — even on single-word `bool` or `int` flags, compiler hoisting and CPU reordering can produce infinite loops or torn interfaces.

## Exact happens-before edges guaranteed by the Go Memory Model

- **Goroutine start**: `go f()` happens-before `f`'s execution begins. (Note: goroutine exit is NOT synchronized with anything unless you explicitly wait via a channel or `sync.WaitGroup`!).
- **Unbuffered channel**: a receive from an unbuffered channel happens-before the corresponding send completes; a send happens-before the corresponding receive completes.
- **Buffered channel (cap `C`)**: the `k`-th receive happens-before the `(k + C)`-th send completes; closing a channel happens-before a receive that returns the zero value because the channel is closed.
- **Locks & Once**: `mu.Unlock()` happens-before a subsequent `mu.Lock()` returns; `once.Do(f)` completion happens-before any `once.Do` call returns.
- **Atomics (`sync/atomic`)**: Go 1.19+ formally guarantees sequentially consistent (`seq_cst`) memory ordering for `sync/atomic` operations (`atomic.Bool`, `atomic.Int64`, `atomic.Pointer[T]`).
