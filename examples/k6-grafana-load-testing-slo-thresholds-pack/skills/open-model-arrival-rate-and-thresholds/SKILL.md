---
name: open-model-arrival-rate-and-thresholds
description: Avoid coordinated-omission bias and fail builds automatically on latency regressions.
---
# Open-Model Arrival-Rate Scenarios & CI Threshold Gates

## Operational Guidance
- Use k6 constant-arrival-rate or ramping-arrival-rate executors instead of pure VU loops so request pacing stays realistic even when the target service slows down.
- Declare strict k6 thresholds (http_req_failed < 0.01, http_req_duration p(95) < 250ms) with abortOnFail so CI exits non-zero on SLO breaches.
