---
name: package-hook-rebaseline-and-alert-routing
description: Keep AIDE alerts actionable by pairing OS patching with deterministic re-initialization.
---
# Controlled Upgrade Re-Baselining & Alert Triage

## Operational Guidance
- Run aide --check immediately before and after scheduled apt/dnf maintenance windows so legitimate package upgrades are cleanly separated from unauthorized edits.
- Parse non-zero AIDE exit bitmasks (added=1, removed=2, changed=4) in systemd timer units and route summaries to ops alerting channels.
