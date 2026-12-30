---
name: encrypted-fallback-cache-and-audit-logs
description: Enable Doppler CLI encrypted fallback files for edge availability and stream activity logs to SIEMs.
---
# Resilient Encrypted Fallback Caching & Webhook Audit Trails

## Operational Guidance
- When launching services via doppler run on VMs or edge hosts, enable encrypted local fallback files (--fallback) with strict 0600 permissions so container restarts succeed even during transient upstream API blips.
- Stream Doppler Activity Logs and secret-change webhooks to security Slack channels/SIEMs and require branch protection or change-request review on production configs.
