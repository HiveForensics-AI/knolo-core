---
name: mqtt-qos-levels-and-session-expiry
description: Avoid broker OOMs and duplicate device actions in MQTT by pairing QoS 1 with idempotent consumers and bounding Session Expiry Intervals.
---
# MQTT QoS Selection & Session Memory Hygiene

## Delivery Contracts
- Default `mqtt` telemetry to `QoS 0` (loss-tolerant high-frequency sensor data) and command/state updates to `QoS 1` paired with idempotent consumers (using monotonic sequence IDs), reserving expensive 4-step `QoS 2` only for rare non-idempotent billing/actuation flows.
- Always set an explicit MQTT 5.0 `Session Expiry Interval` (e.g. 24h) and broker `max_queued_messages` / `max_inflight_messages` limits so permanently offline devices with `clean_start=false` never leak broker RAM indefinitely.
- Use MQTT 5.0 Shared Subscriptions (`$share/<group>/<topic>`) to horizontally load-balance backend ingest workers without duplicating messages.
