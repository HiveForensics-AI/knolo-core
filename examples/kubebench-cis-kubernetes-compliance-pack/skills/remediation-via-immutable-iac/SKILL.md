---
name: remediation-via-immutable-iac
description: Remediate kube-bench findings declaratively in node bootstrap IaC rather than patching live hosts over SSH.
---
# Immutable IaC Remediation & Zero-Privilege Cleanup

## Operational Guidance
- Fix kube-bench file-permission and kubelet-flag failures inside Terraform/OpenTofu node templates, Ansible roles, or RKE2/EKS launch configs so newly autoscaled nodes inherit hardened defaults automatically.
- Delete completed ad-hoc kube-bench pods promptly (ttlSecondsAfterFinished: 300) because worker node benchmark pods mount host /etc and /var paths with hostPID read access.
