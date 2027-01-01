---
name: protobuf-evolution-and-keepalive-sync
description: Prevent wire-incompatible deploys and ENHANCE_YOUR_CALM disconnects.
---
# Buf Schema Breaking Checks & Keepalive Ping Alignment

## Operational Guidance
- Gate Protobuf edits with buf breaking and buf lint in CI, reserving deleted field numbers and names forever to prevent silent wire corruption.
- Align client keepalive time/timeout with server EnforcementPolicy MinTime so aggressive health pings never trigger GOAWAY ENHANCE_YOUR_CALM drops.
