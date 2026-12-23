# Reading `go test -race` Reports and CI Discipline

Go's ThreadSanitizer-backed race detector (`-race`) catches real dynamic races with zero false positives — every reported `WARNING: DATA RACE` is a real bug that MUST be fixed, never suppressed.

## How to read a race stack trace fast

1. Identify the two conflicting accesses (`Write at 0x...` vs `Previous read at 0x...` or `Previous write at 0x...`).
2. Check the goroutine creation stacks (`Goroutine N (running) created at:` and `Goroutine M (finished) created at:`) to trace which lifecycle boundary lacked synchronization.
3. Common surprise: testing code reading a mock spy slice or counter AFTER `srv.Close()` while a background handler goroutine is still winding down — fix the shutdown handshake (`WaitGroup` / done channel) rather than adding `time.Sleep`!

## Race detector operational constraints

- `-race` only detects races along executed code paths and increases memory ~5–10x and CPU ~2–5x; run `go test -race -count=1 ./...` in CI with concurrent stress subtests (`t.Parallel()`, multi-goroutine loops) and note `-race` requires CGO enabled (`CGO_ENABLED=1`) on supported 64-bit platforms.
