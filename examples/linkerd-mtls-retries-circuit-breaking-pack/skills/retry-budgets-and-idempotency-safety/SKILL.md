# Retry Budgets, Idempotency & Timeout Alignment

## Enforcing RetryBudgetCeiling
Naive per-request retries amplify partial brownouts into cluster-wide retry storms.
- Configure `ServiceProfile` or HTTPRoute retry budgets with `retryRatio: 0.2` and a modest `minRetriesPerSecond` (`RetryBudgetCeiling`) so retries add at most 20% extra load to a struggling upstream.
- Mark ONLY strictly idempotent HTTP methods/routes (`GET`, `HEAD`, or `PUT`/`POST` guarded by idempotency keys) as `isRetryable: true`; never enable automatic mesh retries on non-idempotent payment or mutation endpoints.
- Align per-attempt proxy timeouts strictly shorter than the caller's end-to-end deadline (`requestTimeout` > `backendRequestTimeout`) so timed-out requests do not linger as zombie retries.\n