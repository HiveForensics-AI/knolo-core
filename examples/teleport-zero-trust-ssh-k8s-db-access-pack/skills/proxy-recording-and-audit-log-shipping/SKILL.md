---
name: proxy-recording-and-audit-log-shipping
description: Enable proxy-side session recording and ship Teleport audit events to immutable object storage and SIEM.
---
# Proxy-Mode Session Recording & Immutable Audit Export

## Operational Guidance
- Run production clusters in session_recording: proxy-sync mode with S3/GCS bucket storage and object lock so a compromised target host cannot tamper with its own SSH or kubectl audit trail.
- Stream structured JSON audit logs (session.start, db.session.query, kube.request) through Fluent Bit or Event Handler into your SIEM with alerts on privilege escalation and failed MFA attempts.
