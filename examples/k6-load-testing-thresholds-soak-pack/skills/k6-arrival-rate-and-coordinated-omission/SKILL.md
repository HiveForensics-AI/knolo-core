---
name: k6-arrival-rate-and-coordinated-omission
description: Measure true tail latency under saturation in Grafana k6 by using constant/ramping-arrival-rate executors instead of fixed-VU closed loops.
---
# k6 Open-Model Load & Avoiding Coordinated Omission

## Scenario Design
- Use `constant-arrival-rate` or `ramping-arrival-rate` executors in `k6` for API load tests so request rate stays independent of server response time, preventing closed-loop coordinated omission from hiding latency collapses.
- Set `preAllocatedVUs` and `maxVUs` high enough to absorb tail spikes and alert whenever k6 reports `dropped_iterations > 0` (meaning the load generator itself saturated).
- Parameterize realistic user data via `SharedArray` (loaded once across all VUs) to avoid duplicating test datasets in every VU's JavaScript runtime.
