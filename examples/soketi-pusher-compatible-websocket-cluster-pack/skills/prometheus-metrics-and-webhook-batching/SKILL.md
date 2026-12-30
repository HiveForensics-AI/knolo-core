---
name: prometheus-metrics-and-webhook-batching
description: Enable Soketi built-in Prometheus /metrics and batch channel_occupied/vacated webhooks safely.
---
# Built-In Prometheus Telemetry & Batched Webhook Safety

## Operational Guidance
- Enable METRICS_ENABLED=true on an internal-only port (9601) and track soketi_connected, soketi_ws_messages_sent_total, and adapter latency to drive proactive HPA scaling.
- Enable webhook batching (WEBHOOKS_BATCHING_ENABLED=true) and verify HMAC signatures on your backend webhook receiver so presence churn bursts do not DDoS your own API servers.
