---
name: rule-tuning-and-falcosidekick-routing
description: Eliminate alert fatigue while preserving high-severity containment signals.
---
# Low-Noise Rule Overrides & Falcosidekick Incident Routing

## Operational Guidance
- Layer environment-specific allowlists in separate override YAML files using append: true rather than editing upstream default falco_rules.yaml.
- Route CRITICAL/ERROR alerts through Falcosidekick to SIEM and PagerDuty with container image, pod UID, and parent process metadata attached.
