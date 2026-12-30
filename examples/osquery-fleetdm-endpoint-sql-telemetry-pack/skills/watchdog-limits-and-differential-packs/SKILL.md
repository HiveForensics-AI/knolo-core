---
name: watchdog-limits-and-differential-packs
description: Keep osquery watchdog enabled with tight CPU/RAM caps and run scheduled queries in differential mode.
---
# osquery Watchdog Guardrails & Differential Telemetry Packs

## Operational Guidance
- Keep osqueryd --disable_watchdog=false with strict --watchdog_memory_limit (e.g. 200 MB) and --watchdog_utilization_limit (e.g. 20%) so an expensive ad-hoc SQL join across hash/file tables never degrades production servers or laptops.
- Schedule recurring FleetDM/osquery inventory queries in differential mode (logging only added/removed rows since the previous run) with explicit splay jitter rather than dumping full snapshot tables every 5 minutes.
