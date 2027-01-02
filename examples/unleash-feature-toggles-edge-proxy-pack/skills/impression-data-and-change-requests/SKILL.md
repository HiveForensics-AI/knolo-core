---
name: impression-data-and-change-requests
description: Require peer-approved Change Requests for production toggles and stream impression events for experiment analysis.
---
# Impression Events, Production Change Requests & Archive Audits

## Governance & Auditability
- Enable mandatory Change Requests on `production` environments so every percentage bump or kill-switch flip has peer review and audit trail attribution.
- Emit SDK `impression` events selectively on active A/B experiments only, avoiding unnecessary telemetry volume on permanent operational toggles.
