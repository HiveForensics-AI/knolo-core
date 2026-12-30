---
name: virtual-keys-budgets-and-rpm-caps
description: Enforce per-team LiteLLM virtual keys backed by PostgreSQL with hard max_budget, rpm_limit, and tpm_limit.
---
# Virtual-Key Spend Caps, Rate Limits & Master-Key Isolation

## Operational Guidance
- Keep LITELLM_MASTER_KEY strictly for admin CI/ops provisioning and issue scoped virtual keys per application or team with explicit max_budget, budget_duration (e.g. 30d), rpm_limit, and allowed models list.
- Back multi-replica LiteLLM Proxy deployments with shared PostgreSQL and Redis so spend tracking and rate-limit counters remain synchronized across horizontal proxy pods.
