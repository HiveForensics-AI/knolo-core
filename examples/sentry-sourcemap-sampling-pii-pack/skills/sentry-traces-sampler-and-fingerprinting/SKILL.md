---
name: sentry-traces-sampler-and-fingerprinting
description: Avoid Sentry quota exhaustion and alert fatigue using tracesSampler rules, ignoreErrors Hygiene, and deterministic issue fingerprinting.
---
# Sampling Cost Control & Grouping Hygiene

## Quota & Signal Quality
- Replace flat `tracesSampleRate: 1.0` in production with a `tracesSampler` function that returns `0` for `/healthz`, `/metrics`, and `OPTIONS` preflights, `0.02–0.1` for high-QPS endpoints, and `0.5–1.0` for checkout/auth paths.
- Use `beforeSend` or server-side Inbound Filters to drop noisy browser-extension errors and bot network aborts rather than burning event quota.
- Set explicit `scope.setFingerprint(['downstream-timeout', serviceName])` on structured operational errors so transient RPC failures group cleanly instead of creating thousands of duplicate issues.
