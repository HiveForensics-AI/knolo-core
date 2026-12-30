---
name: epoch-interruption-and-fuel-budgets
description: Bound untrusted guest execution time deterministically with Wasmtime epoch_interruption or fuel metering.
---
# Wasmtime Epoch Interruption & Deterministic CPU Fuel Caps

## Operational Guidance
- Enable Config::epoch_interruption(true) (with a lightweight host ticker thread calling engine.increment_epoch()) or Config::consume_fuel(true) before instantiating any untrusted plugin so infinite loops trap cleanly instead of wedging host threads.
- Prefer epoch interruption for high-throughput latency-sensitive hosts (lower runtime overhead than instruction-level fuel) and reserve fuel metering when you need exact deterministic gas accounting across architectures.
