---
name: postgres-retention-and-vacuum-cleanup
description: Configure GLITCHTIP_MAX_EVENT_LIFE_DAYS and periodic PostgreSQL cleanup to keep issue queries sub-second.
---
# PostgreSQL Event Retention & Table-Bloat Prevention

## Operational Guidance
- Set GLITCHTIP_MAX_EVENT_LIFE_DAYS (for example 30-90 days) and verify Celery Beat scheduled cleanup tasks complete cleanly so PostgreSQL issue_event tables do not grow unbounded.
- Tune PostgreSQL autovacuum on high-churn event and issue-tag tables and monitor index bloat so GlitchTip search and alert queries stay responsive.
