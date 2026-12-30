---
name: custom-decoders-and-alert-level-tuning
description: Version custom Wazuh decoders/rules in Git and tune noisy benign rules without disabling whole rule groups.
---
# Git-Versioned Custom Rules & Surgical Noise Reduction

## Operational Guidance
- Keep custom Wazuh decoders and local_rules.xml in version control and validate every edit with wazuh-logtest in CI before deploying to manager clusters so syntax mistakes never break alert ingestion.
- Suppress known benign scheduled jobs (backup agents, config management runs) using narrow child rules matching exact user/process/host fields at level=0 instead of weakening parent intrusion rules globally.
