---
name: latency-jitter-and-reset-peer-toxics
description: Combine latency, jitter, bandwidth, slicer, and reset_peer toxics to validate retry budgets and circuit breakers.
---
# Latency Jitter, Partial Packet Slicing & Retry-Storm Tests

## Operational Guidance
- Test downstream slowness using latency + jitter toxics (e.g. 400ms +/- 150ms) and verify circuit breakers open cleanly without triggering unbounded retry amplification.
- Use reset_peer and limit_data toxics mid-stream to validate idempotency keys on payment/order writes and clean connection-pool eviction when TCP connections drop abruptly.
