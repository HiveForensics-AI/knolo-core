---
name: elasticsearch-analytics-ilm-and-payload-redaction
description: Configure Elasticsearch ILM rollover/retention for Gravitee analytics and disable full-body logging on PII routes.
---
# Analytics ILM Retention & Sensitive Header/Body Redaction

## Operational Guidance
- Enable Elasticsearch/OpenSearch ILM policies with daily rollover and explicit delete phases (e.g., 30-90 days) so Gravitee request analytics never exhaust cluster disk space.
- Keep full request/response payload logging disabled by default on production APIs, enabling conditional time-boxed logging with Authorization/Cookie header masking only during active debugging.
