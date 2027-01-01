---
name: compiled-srs-rule-sets-and-split-dns
description: Replace legacy geoip/geosite databases with binary SRS rule-sets and deterministic DoH/local split DNS rules.
---
# Compiled SRS Rule-Sets & Split DNS Resolution

## Operational Guidance
- Pre-compile remote rule-sets into binary .srs files with pinned update_interval and download_detour to cut startup RAM and prevent DNS bootstrap deadlocks.
- Pair dns.rules with independent_cache and disable_cache on private corporate domains so internal split-horizon lookups never leak to public DoH resolvers.
