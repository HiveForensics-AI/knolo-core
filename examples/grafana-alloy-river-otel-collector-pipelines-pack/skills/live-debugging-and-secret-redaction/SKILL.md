---
name: live-debugging-and-secret-redaction
description: Redact PII/tokens in Alloy loki.process and otelcol.processor.transform stages and restrict the UI port.
---
# In-Pipeline PII Redaction & Alloy UI Access Control

## Operational Guidance
- Strip Authorization headers, cookies, and API keys using loki.process stage.replace and otelcol.processor.attributes delete rules before logs or spans leave the cluster.
- Bind Alloy's HTTP debugging UI (port 12345) to loopback or cluster-internal NetworkPolicies and monitor alloy_component_controller_evaluating metrics for stalled pipelines.
