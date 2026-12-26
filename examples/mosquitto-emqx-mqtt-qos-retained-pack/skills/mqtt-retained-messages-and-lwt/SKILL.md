---
name: mqtt-retained-messages-and-lwt
description: Keep MQTT topic trees clean and accurate using deliberate retained-message lifecycles, Last Will and Testament presence, and bounded topic depth.
---
# Retained Messages, LWT & Topic Design

## Topic Architecture
- Reserve `retain=true` strictly for latest device state/config topics (never for event streams or commands, which would replay old actions on every reconnect), and clear stale retained state by publishing a zero-byte retained payload.
- Configure a Last Will and Testament (LWT) with `Will Delay Interval` (e.g. 15–30s) so brief cellular flaps do not spam false offline alerts.
- Never start topic names with a leading slash (`/devices/...` creates an unnecessary empty root level) and avoid unbounded high-cardinality dynamic segments in ACL wildcards.
