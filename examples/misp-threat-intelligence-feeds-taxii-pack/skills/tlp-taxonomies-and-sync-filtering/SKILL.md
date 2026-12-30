---
name: tlp-taxonomies-and-sync-filtering
description: Enforce TLP (Traffic Light Protocol) and Sharing Group boundaries on MISP push/pull server syncs.
---
# TLP Governance & Scoped Inter-Org Sync Filters

## Operational Guidance
- Require explicit TLP tags (tlp:clear, tlp:green, tlp:amber, tlp:red) and Distribution levels on every MISP Event, applying strict pull/push sync filter rules so internal tlp:amber/red incident indicators never leak to external partner instances.
- Keep MISP automation API keys scoped to dedicated read-only SIEM sync users (with IP allowlists) separate from analyst/admin accounts.
