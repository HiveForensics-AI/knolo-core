# Exponential Backoff with Full Jitter

- Retry only transient failures: connection resets, DNS timeouts, `408 Request Timeout`, `429 Too Many Requests`, and `502`/`503`/`504` responses.
- Never retry `400`, `401`, `403`, `404`, or `422` client errors.
- Compute sleep duration with capped exponential backoff and full jitter: `sleep = uniform(0, min(max_cap, base * 2 ** attempt))`.
- Full jitter spreads retry storms across time and avoids thundering herds when an upstream recovers from an outage.
- Enforce both a per-attempt timeout and an overall end-to-end deadline budget so retries cannot amplify tail latency past caller SLOs.
