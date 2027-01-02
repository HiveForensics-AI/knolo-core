---
name: eventbridge-archive-replay-and-idempotency
description: Replay historical EventBridge events safely without re-triggering side effects like emails by filtering on replay-name and enforcing consumer idempotency.
---
# Archive Replay Safety & API Destinations

## Recovery Operations
- Enable EventBridge **Archives** (with bounded retention such as 7–30 days) on domain event buses to allow targeted incident recovery via `StartReplay`.
- Guard side-effecting rules (customer emails, SMS, billing) with `"replay-name": [{"exists": false}]` in their event patterns so replaying events to rebuild a read projection never spams users.
- Set explicit `InvocationRateLimitPerSecond` on EventBridge API Destinations to respect third-party webhook rate limits and manage OAuth token refresh automatically via Connections.
