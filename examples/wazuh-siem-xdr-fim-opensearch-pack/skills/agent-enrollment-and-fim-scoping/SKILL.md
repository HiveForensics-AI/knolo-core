---
name: agent-enrollment-and-fim-scoping
description: Enroll Wazuh agents over TLS authd with password/CA verification and scope FIM strictly to critical paths.
---
# Authenticated Agent Enrollment & Low-Noise FIM Scoping

## Operational Guidance
- Require TLS certificate or enrollment-password verification in Wazuh authd (use_password=yes or agent CA) and group hosts cleanly via centralized agent.conf profiles (linux-prod, k8s-workers, db-hosts).
- Scope File Integrity Monitoring (syscheck) to high-value system/config paths (/etc, /usr/bin, /usr/sbin, SSH authorized_keys) with explicit <ignore> patterns for high-churn logs/caches so agents stay low-CPU and alerts stay actionable.
