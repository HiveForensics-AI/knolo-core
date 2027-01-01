---
name: multi-target-relabeling-and-egress-scope
description: Scale synthetic probing cleanly without exposing an internal SSRF relay.
---
# Prometheus Multi-Target Relabeling & SSRF Egress Isolation

## Operational Guidance
- Use Prometheus file_sd_configs with standard __param_target relabeling so targets are managed declaratively without restarting Blackbox Exporter.
- Restrict Blackbox Exporter network egress via NetworkPolicy so it cannot be abused to probe cloud metadata (169.254.169.254) or internal admin ports.
