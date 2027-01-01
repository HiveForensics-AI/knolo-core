---
name: gdpr-anonymization-and-raw-log-pruning
description: Stay GDPR-compliant and keep matomo_log_link_visit_action tables bounded.
---
# Privacy Anonymization & Scheduled Raw Log Deletion

## Operational Guidance
- Enable 2-byte IP anonymization, cookieless tracking where appropriate, and automated deletion of raw visit logs older than 90-180 days while keeping aggregated reports.
- Run ./console core:purge-old-archive-data and optimize fragmented tables during low-traffic maintenance windows.
