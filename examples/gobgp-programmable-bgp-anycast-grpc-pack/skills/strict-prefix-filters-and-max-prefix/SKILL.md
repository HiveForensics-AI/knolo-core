---
name: strict-prefix-filters-and-max-prefix
description: Lock GoBGP neighbor sessions with explicit import/export prefix-sets, max-prefix limits, and MD5/GTSM security.
---
# Strict Prefix-Set Filtering, Max-Prefix Caps & Session Hardening

## Operational Guidance
- Define explicit GoBGP prefix-sets and import/export policies on every eBGP/iBGP peer so an application controller bug can only advertise approved /32 or /128 service VIPs and never leak full internet tables or transit routes.
- Set conservative prefix-limit max-prefixes and TCP MD5/AO authentication plus GTSM (TTL security) on eBGP sessions to prevent route-table exhaustion and BGP session hijacking.
