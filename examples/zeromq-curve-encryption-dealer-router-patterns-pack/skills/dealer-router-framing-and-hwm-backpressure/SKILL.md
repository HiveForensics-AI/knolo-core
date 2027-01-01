---
name: dealer-router-framing-and-hwm-backpressure
description: Build resilient asynchronous brokers without silent message drops or blocking deadlocks.
---
# DEALER/ROUTER Identity Framing & HWM Backpressure

## Operational Guidance
- Always preserve the leading routing-identity frame and empty delimiter frame in ROUTER/DEALER protocols and set ZMQ_ROUTER_MANDATORY when unroutable peers must return EHOSTUNREACH.
- Tune ZMQ_SNDHWM and ZMQ_RCVHWM explicitly and remember PUB sockets drop messages at HWM while DEALER/PUSH sockets block or return EAGAIN.
