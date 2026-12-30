---
name: shared-subscriptions-and-queue-bounds
description: Use MQTT 5 shared subscriptions and bounded max_offline_messages to stop slow consumers from exhausting broker RAM.
---
# Shared Subscriptions & Bounded Session Queue Limits

## Operational Guidance
- Route high-rate IoT fan-in topics to backend worker pools via MQTT 5 shared subscriptions ($share/ingestors/devices/+/telemetry) rather than a single non-shared subscriber that becomes a single-core bottleneck.
- Enforce explicit max_online_messages, max_offline_messages, and persistent_client_expiration (24h) in vernemq.conf so disconnected QoS 1/2 devices cannot fill LevelDB disks indefinitely.
