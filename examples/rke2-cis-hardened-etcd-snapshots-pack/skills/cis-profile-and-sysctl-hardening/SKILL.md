---
name: cis-profile-and-sysctl-hardening
description: Enable RKE2 profile: cis with required etcd system user, kernel sysctls, and PodSecurity admission.
---
# RKE2 CIS Compliance Profile & Host Kernel Guardrails

## Operational Guidance
- Provision the dedicated etcd OS user and required kernel sysctl parameters (vm.panic_on_oom=0, kernel.panic=10, protect_regular/protect_symlinks) before enabling profile: cis in /etc/rancher/rke2/config.yaml.
- Validate CIS compliance after every minor Kubernetes bump using kube-bench against the RKE2 benchmark profile and keep PodSecurity Admission set to restricted/baseline by namespace.
