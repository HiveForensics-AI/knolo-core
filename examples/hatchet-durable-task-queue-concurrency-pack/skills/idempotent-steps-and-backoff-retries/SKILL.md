---
name: idempotent-steps-and-backoff-retries
description: Design Hatchet DAG steps with step-level timeouts, exponential backoff, and non-retryable terminal errors.
---
# Step Timeouts, Exponential Backoff & Non-Retryable Failures

## Operational Guidance
- Split multi-stage pipelines into small, idempotent Hatchet tasks with explicit executionTimeout and scheduleTimeout values so a stuck external API call fails fast and retries only the failed step instead of re-running completed upstream work.
- Configure backoffFactor and backoffMaxSeconds for rate-limited third-party APIs (paired with Hatchet declarative rateLimits), and raise NonRetryableError for permanent 4xx schema or auth errors.
