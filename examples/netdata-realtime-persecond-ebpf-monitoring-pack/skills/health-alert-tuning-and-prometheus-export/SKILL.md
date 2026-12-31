---
name: health-alert-tuning-and-prometheus-export
description: Eliminate alert fatigue with Netdata health.d hysteresis overrides and export selected metrics to Prometheus/Mimir.
---
# Alert Hysteresis Tuning & Prometheus Interoperability

## Operational Guidance
- Customize noisy default thresholds via /etc/netdata/health.d/ overrides using delay: up/down hysteresis and route notifications by role (sysadmin, dba, webmaster) to Slack/PagerDuty/Webhook.
- Disable unused plugin collectors explicitly in netdata.conf and expose filtered /api/v1/allmetrics?format=prometheus endpoints when integrating with existing Prometheus/Grafana SLO dashboards.
