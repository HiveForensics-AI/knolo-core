---
name: analytics-pii-masking-and-session-replay
description: Stay GDPR/SOC2 compliant in PostHog/Amplitude by masking sensitive inputs in Session Replay, stripping PII properties, and setting SDK batch/flush limits.
---
# Privacy, Session Replay & SDK Hygiene

## Compliance & Reliability
- Enable strict input masking (`maskAllInputs: true`, `maskTextSelector` / `.ph-no-capture`) on PostHog Session Replay so passwords, tokens, API keys, and financial/health forms are never recorded.
- Never pass raw passwords, secret tokens, or unneeded PII into event properties; sanitize payloads in a central analytics wrapper.
- Flush server-side SDK queues gracefully (`await posthog.shutdown()`) inside serverless handlers and `SIGTERM` hooks so the final batch of events is never dropped.
