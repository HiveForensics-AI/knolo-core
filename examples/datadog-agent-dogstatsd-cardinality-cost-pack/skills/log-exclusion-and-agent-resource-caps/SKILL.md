---
name: log-exclusion-and-agent-resource-caps
description: Keep observability spend predictable and host overhead negligible.
---
# Log Exclusion Filters, Sensitive Scrubbing & Agent CPU Caps

## Operational Guidance
- Configure Datadog Agent processing_rules at the edge to exclude verbose healthcheck/debug logs and redact tokens/PII before shipping.
- Pin explicit CPU/memory limits on the DaemonSet containers (agent, trace-agent, process-agent, system-probe) and disable unused eBPF collectors on small nodes.
