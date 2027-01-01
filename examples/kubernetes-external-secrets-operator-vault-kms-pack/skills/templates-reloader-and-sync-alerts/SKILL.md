---
name: templates-reloader-and-sync-alerts
description: Render structured config secrets cleanly and trigger safe rolling restarts on rotation.
---
# ESO Go Templates, Checksum Rollouts & Sync Alerts

## Operational Guidance
- Use target.template.engineVersion: v2 to assemble database URLs or TLS bundles without duplicating raw values across multiple Secret keys.
- Alert on externalsecret_sync_calls_error metrics and pair rotated Secrets with Stakater Reloader or explicit rollout triggers.
