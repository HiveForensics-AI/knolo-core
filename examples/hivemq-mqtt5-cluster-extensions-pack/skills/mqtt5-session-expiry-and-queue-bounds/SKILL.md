---
name: mqtt5-session-expiry-and-queue-bounds
description: Cap MQTT 5 Session Expiry Interval and queued-messages-max-size in HiveMQ to protect cluster memory/disk.
---
# MQTT 5 Session Expiry Caps & Offline Queue Protection

## Operational Guidance
- Enforce a server-side maximum session-expiry-interval and per-client queued-messages max-size/discard strategy in HiveMQ config.xml so millions of abandoned IoT devices cannot accumulate unbounded QoS 1/2 queues.
- Require MQTT 5 Message Expiry Interval on telemetry publishes so stale sensor readings drop automatically rather than flooding reconnecting devices with hours-old backlog.
