---
name: retry-backoff-and-dead-letter
description: Configure bounded retries, jittered backoff, timeouts, and dead-letter handling for webhook delivery.
---

# Retry Backoff, Timeouts, and Dead-Letter Handling

## Core Rules

1. **Enforce strict per-attempt timeouts.** Set both a TCP connect timeout (for example, 3–5 seconds) and a total response timeout (for example, 10–15 seconds). Never let a slow receiver pin delivery workers indefinitely.
2. **Classify retryable vs terminal status codes.** Retry network errors, timeouts, `408 Request Timeout`, `429 Too Many Requests`, and `5xx` server errors. Treat `2xx` as delivered and most `4xx` errors (`400`, `401`, `403`, `404`, `410`, `422`) as terminal failures that should not be retried automatically.
3. **Use exponential backoff with full jitter.** Compute delay as `random(0, min(capMs, baseMs * 2 ** attempt))` to prevent thundering-herd retries when a customer endpoint recovers from an outage.
4. **Honor `Retry-After` within safe bounds.** When a receiver returns `429` or `503` with a `Retry-After` header (delta-seconds or HTTP-date), clamp the delay between a minimum floor and a maximum ceiling so a malicious header cannot stall the queue for years.
5. **Move exhausted deliveries to a dead-letter queue (DLQ).** Cap total attempts (for example, 8 attempts over 24 hours), record the final status code and sanitized error summary, and alert the endpoint owner with a manual replay option.

## Verification Checklist

- `400` and `404` responses stop after attempt 1 and record a terminal failure.
- `503` and `429` responses schedule jittered retries up to the configured attempt ceiling.
- Exhausted deliveries land in the DLQ with redacted headers (no signing secret or authorization tokens stored in plaintext error logs).
