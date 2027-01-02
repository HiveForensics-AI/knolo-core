# Previous stat work still pending when a retry starts

A metadata lookup fails. The caller reports an error, releases a queue
slot and retries immediately. Meanwhile, sibling lookups from the first
attempt may still be running. Even two modest batches can overlap.

Measure outstanding work on the old attempt at the instant the next
attempt starts. Keep a separate counter per attempt. The peak across
the entire process cannot tell you whether the overlap was intentional.
Check whether both attempts are meant to share a serial queue.

A rejected Promise.all leaves its siblings in flight. Stop scheduling
new work on failure, wait for issued operations to settle, then propagate
the error and release the slot. Keep the failure visible. A timeout by
itself does not cancel an operation.

Hold one lookup behind a test barrier and fail another. Observe the
counter at handoff, release the barrier and repeat with a drain step.
The second attempt should see zero pending siblings. Use a barrier
instead of a sleep so that slow machines exercise the same ordering.
