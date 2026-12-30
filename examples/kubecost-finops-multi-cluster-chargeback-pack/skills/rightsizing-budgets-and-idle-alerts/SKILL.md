---
name: rightsizing-budgets-and-idle-alerts
description: Automate Kubecost recurring budget alerts, orphaned-disk detection, and GPU idle-waste audits.
---
# Recurring FinOps Alerts, Orphaned Assets & GPU Efficiency

## Operational Guidance
- Enable Kubecost automated Slack/Webhook alerts for weekly namespace budget overruns, unattached PersistentVolumes, idle LoadBalancers, and pods with <15% CPU/RAM efficiency.
- Audit GPU node utilization separately using DCGM metrics integrated into Kubecost so expensive multi-GPU nodes running low-duty interactive notebooks are spotted and consolidated rapidly.
