---
name: grafana-unified-alerting-and-rbac
description: Secure multi-team Grafana instances with OIDC/SAML group-to-role mapping, disabled anonymous/viewer-edit access, and structured Unified Alerting.
---
# Unified Alerting & Access Control

## Security & Alerting
- Disable `auth.anonymous` and self-signup in production (`GF_USERS_ALLOW_SIGN_UP=false`), integrating OIDC/SAML with IdP group-to-Grafana-Team/Role mapping (`role_attribute_path`) so editors only modify their own team's folders.
- Manage Grafana **Unified Alerting** contact points, mute timings, and notification policy trees as code, ensuring every alert rule sets explicit `NoData` (`KeepLast` vs `Alerting`) and `ExecErr` states.
- Enable query-result caching (`[caching]`) on expensive SQL/BigQuery/Snowflake datasources to protect warehouse spend.
