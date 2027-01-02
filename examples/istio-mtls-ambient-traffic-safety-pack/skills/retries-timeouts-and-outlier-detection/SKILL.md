# VirtualService Timeouts, Retry Budgets & Outlier Detection

## Stopping Cascading Retry Storms
- Always set explicit `timeout` and bounded `retries` (`attempts: 2`, `perTryTimeout`, `retryOn: connect-failure,refused-stream,503`) only on idempotent routes—never retry non-idempotent `POST` mutations blindly.
- Configure `DestinationRule` `outlierDetection` (`consecutive5xxErrors`, `baseEjectionTime`, `maxEjectionPercent: 50`) so poisoned pods are ejected quickly while keeping at least half the pool serving during brownouts.\n