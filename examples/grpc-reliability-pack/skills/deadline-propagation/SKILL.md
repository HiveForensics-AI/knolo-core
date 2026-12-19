# gRPC Deadline Propagation and Cancellation

## Hazard

gRPC RPCs without an explicit client deadline wait indefinitely when a downstream service stalls, tying up HTTP/2 streams, goroutines or worker threads, and connection pools until the caller exhausts memory or file descriptors. A second failure mode occurs when an intermediate gateway applies a fresh static timeout instead of propagating the remaining incoming deadline, allowing downstream work to continue after the upstream caller has already timed out.

## Checklist

1. Set a bounded deadline on every outbound unary and streaming RPC; never rely on an unbounded default context.
2. Propagate the incoming deadline (`grpc-timeout`) to every downstream hop so child RPCs inherit the remaining budget rather than starting a new full timeout window.
3. Observe context cancellation inside long-running handlers and streaming loops (`ctx.Done()` in Go, `signal` in Node.js, `context.is_active()` in Python) and release database locks or open iterators immediately when the peer cancels.
4. Distinguish `DEADLINE_EXCEEDED` (code `4`) from `CANCELLED` (code `1`) in metrics and caller logic: a client-side timeout reports `DEADLINE_EXCEEDED` locally while the server observes `CANCELLED` once the `RST_STREAM` frame arrives.
5. Reserve a small margin for serialization and network transit at gateways so deadline propagation rejects expired requests before invoking expensive backend work.
