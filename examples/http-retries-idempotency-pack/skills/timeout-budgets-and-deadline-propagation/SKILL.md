---
name: timeout-budgets-and-deadline-propagation
description: Budget pool waits, connection setup, headers and body reads across services and cancel work after the caller leaves.
---

# Carry one deadline through the call graph

Start a monotonic timer when the service accepts work, including admission queues. Take the tighter of the local service limit and the caller's remaining allowance. Give the request one total budget for all attempts, backoff and response delivery. A per-hop timeout that resets on each dispatch can leave several services working after the caller has given up.

## Locate the missing time

Record both cold and reused connections. Follow one trace from queue admission through the last response byte.

- **Pool acquisition and resolution** can wait before a socket exists. Check whether the client's connection timer includes DNS, proxy selection and waiting for a pooled connection.
- **Connect** may cover only TCP. Inspect TLS handshake and proxy tunnel limits separately. Compare cold starts after a deploy with steady-state traffic. A short threshold tuned only on warm sockets can turn a rollout into a retry burst.
- **Write and response headers** need distinct coverage. A server can read uploads slowly or spend most of the budget producing the first response. Determine when the headers timer starts and whether it includes uploading the body.
- **Response body** needs a total bound even if there is an idle timeout. A stream sending a byte just before each idle threshold can stay alive indefinitely. For intentional long-lived streams define a separate lifetime and progress policy.

Keep phase limits within the outer deadline. Check whether cancellation covers each underlying operation. A timer around a future may stop the caller waiting while the transport keeps running. Choose thresholds using downstream latency distributions, connection mix, network variance and an acceptable false timeout rate. [AWS's timeout guidance](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) describes the cold connection problem.

## Pass the budget on

At each outgoing call recompute `available = localDeadline - monotonicNow - returnReserve`. Include serialization and cleanup in the reserve. Stop if available cannot fund useful work. Give the child at most the smaller of its own limit and the available budget. A retry repeats this calculation after backoff. For sequential children, leave time for required later stages. For parallel calls, share the parent deadline and bound aggregate concurrency separately.

Use the framework's deadline propagation when available. For a custom HTTP contract, document units, rounding, maximum duration and expired handling. A monotonic timestamp cannot be compared across hosts. A relative duration measured at send can overstate remaining time by transit and queue delay. Deduct a margin, round down and keep enforcing the caller's own timer. A shared absolute UTC deadline requires a clock skew allowance and conversion to a local monotonic timer. Cap incoming values and treat an expired value as exhausted.

## Cancel abandoned work

Tie queue entries, sleeps, outgoing streams and database operations to the request cancellation scope. Remove queued work, signal active operations and release permits in cleanup. Cancel the affected stream on a multiplexed transport without disrupting unrelated calls. Observe whether the downstream handler stops. A proxy may buffer a request or mask a disconnect.

Bound cancellation with downstream timeouts where cancellation cannot interrupt an operation. Track completions after cancellation, pool occupancy and work still active after the deadline. A committed write can survive a disconnect. Reconcile its outcome before replay. For a durable job accepted independently, expose job status and give its worker a separate bounded lifetime.

Work through the [incident runbook](knowledge/trace-budget.md). When citing this skill, include the image state root and query receipt ID. A receipt is an integrity check. It does not mean a claim is proven.
