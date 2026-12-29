# Retry Policies, `per_try_timeout`, and Deadline Budgets

Blindly retrying every failed request turns a brief upstream hiccup into a 4x–10x self-inflicted traffic amplification storm and causes duplicate writes on non-idempotent APIs.

## Safe `retry_on` selection

- Restrict automatic retries to strictly idempotent endpoints (`GET`, `HEAD`, `OPTIONS`, or endpoints carrying explicit idempotency keys) and narrow `retry_on` conditions: `connect-failure`, `refused-stream`, `reset`, `retriable-status-codes` (`503`), and `envoy-ratelimited` only when backed by exponential backoff.
- Avoid retrying `5xx` broadly on `POST`/`PATCH` routes unless the backend enforces idempotency tokens, and NEVER retry `4xx` client errors.
- Include `retry_host_predicate: envoy.retry_host_predicates.previous_hosts` so retries land on a DIFFERENT upstream endpoint rather than re-hitting the same failing host.

## Coordinating route timeout and `per_try_timeout`

- Always set `per_try_timeout` strictly lower than the overall route `timeout` (for example `timeout: 3s`, `num_retries: 2`, `per_try_timeout: 900ms`) and configure `retry_back_off` (`base_interval: 50ms`, `max_interval: 500ms`) so retries have room to succeed within the caller's deadline while respecting upstream `x-envoy-upstream-rq-timeout-ms` propagation.
