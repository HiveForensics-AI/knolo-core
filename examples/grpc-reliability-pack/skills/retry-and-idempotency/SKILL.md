# gRPC Retry Policy and Idempotency Guards

## Hazard

Retrying non-idempotent RPCs (such as payment capture, ledger debit, or resource creation) after `UNAVAILABLE`, `UNKNOWN`, or `DEADLINE_EXCEEDED` causes duplicate side effects whenever the server committed the mutation before the response frame was lost. Unbounded client retries during a backend outage also create retry storms that prevent overloaded replicas from recovering.

## Checklist

1. Restrict automatic service-config retries (`retryPolicy.retryableStatusCodes`) to transient transport failures such as `UNAVAILABLE` (code `14`), and only on methods proven idempotent.
2. Never retry `INVALID_ARGUMENT`, `PERMISSION_DENIED`, `UNAUTHENTICATED`, `FAILED_PRECONDITION`, or `UNIMPLEMENTED`; these errors are deterministic and waste capacity.
3. Require a caller-generated idempotency key in request metadata or payload for mutating RPCs that opt into retry or hedging, and enforce deduplication atomically in the storage transaction.
4. Configure exponential backoff with jitter (`initialBackoff`, `maxBackoff`, `backoffMultiplier`) and a bounded `maxAttempts` (typically `3` to `5`), paired with channel-wide `retryThrottling` (`maxTokens`, `tokenRatio`) so failing backends are not amplified by retry storms.
5. Disable hedging for mutating RPCs and ensure retry budgets fit strictly inside the overall RPC deadline.
