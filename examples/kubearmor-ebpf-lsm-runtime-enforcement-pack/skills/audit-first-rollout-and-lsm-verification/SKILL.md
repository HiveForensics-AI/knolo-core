---
name: audit-first-rollout-and-lsm-verification
description: Verify host kernel LSM support (BPF-LSM/AppArmor/SELinux) and roll out KubeArmor policies in Audit mode first.
---
# Kernel LSM Verification & Audit-First Policy Rollouts

## Operational Guidance
- Check karmor probe across worker nodes to confirm active Linux Security Modules (BPFLSM, AppArmor, or SELinux) before relying on KubeArmor Block enforcement in production.
- Deploy every new KubeArmorPolicy with action: Audit first across a full traffic cycle (including cron jobs, health probes, and log rotators), reviewing telemetry logs before flipping critical rules to action: Block.
