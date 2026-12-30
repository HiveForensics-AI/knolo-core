---
name: timeouts-deadlines-and-retry-skip
description: Set explicit asynq.Timeout/Deadline and return asynq.SkipRetry for non-transient validation errors.
---
# Bounded Task Timeouts & Non-Retryable Error Handling

## Operational Guidance
- Attach explicit asynq.Timeout() and asynq.MaxRetry() options on every enqueued task and honor context cancellation inside handlers so stuck external API calls release worker goroutines promptly.
- Wrap permanent client/schema errors with asynq.SkipRetry so invalid payloads move straight to the Dead Letter Archive instead of churning worker retries and paging repeatedly.
