---
name: flow-control-and-log-iw-size-tuning
description: Prevent dropped packets under bursts without letting dead destinations stall local daemons.
---
# Flow-Control Backpressure & Fetch Window Sizing

## Operational Guidance
- Size log-iw-size, log-fetch-limit, and max-connections carefully so total source windows stay below global log-fifo-size, and enable flags(flow-control) only on paths where backpressure is safe.
- Isolate local /var/log writes in separate log{} paths from remote SIEM destinations so WAN outages never block local audit logs.
