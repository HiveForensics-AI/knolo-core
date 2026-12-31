---
name: distributed-sites-and-rule-based-inheritance
description: Scale Checkmk across regions with distributed remote sites and folder-inherited rule sets.
---
# Distributed Site Scaling & Folder-Based Rule Governance

## Operational Guidance
- Deploy dedicated Checkmk remote sites inside isolated cloud VPCs/datacenters managed from a central configuration site via Livestatus over TLS, eliminating cross-WAN SNMP/agent polling jitter.
- Structure hosts into environment/service folders with host tags and labels so thresholds, notification periods, and service discovery rules inherit cleanly instead of per-host overrides.
