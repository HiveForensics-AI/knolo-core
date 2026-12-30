---
name: host-policies-and-siem-alert-routing
description: Apply KubeArmorHostPolicy carefully with kube-system exclusions and stream alerts to SIEM/OTel sinks.
---
# Host-Level Hardening Guardrails & SIEM Alert Integration

## Operational Guidance
- Exclude kube-system, CNI daemons, and node-monitoring agents explicitly when authoring KubeArmorHostPolicy rules so host-level file or binary blocks never break kubelet or containerd operations.
- Stream KubeArmor gRPC/JSON alerts (via kubearmor-relay -> Fluent Bit/Vector/SIEM) filtered on severity >= 5 and action=Block so security teams receive immediate high-signal intrusion alerts.
