# Classic Go Data Race Traps

Even idiomatic-looking Go code introduces subtle data races through hidden shared backing arrays, multi-word values, or misordered `WaitGroup.Add` calls.

## High-frequency concurrency pitfalls

- **Concurrent map access**: Go maps panic fatally (`fatal error: concurrent map read and map write`) — NOT a recoverable panic! Guard maps with `sync.RWMutex` or `sync.Map` (when keys are mostly written once and read heavily across many cores).
- **Slice `append` sharing backing arrays**: two goroutines calling `append(baseSlice, x)` on a shared slice with spare capacity (`cap > len`) overwrite the exact same backing array slot concurrently! Always use full 3-index slice expressions (`base[:len(base):len(base)]`) to force copy-on-append when sharing read-only prefixes.
- **Torn 2-word interfaces & slices**: reading/writing an `error`, `interface{}`, `string`, or `[]byte` without synchronization can pair the type pointer of Value A with the data pointer of Value B, causing arbitrary memory corruption and segfaults!
- **`sync.WaitGroup.Add` inside goroutine**: calling `wg.Add(1)` inside `go func() { wg.Add(1) ... }()` races with `wg.Wait()` returning early; ALWAYS call `wg.Add(1)` in the parent goroutine BEFORE the `go` statement.
