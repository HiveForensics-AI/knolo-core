---
name: protect-kernel-defaults-and-upgrades
description: Harden K3s nodes with --protect-kernel-defaults, secrets encryption, and system-upgrade-controller Plans.
---
# Secrets Encryption, Kernel Guardrails & Rolling Upgrades

## Operational Guidance
- Enable --secrets-encryption from initial bootstrap (and rotate keys cleanly via k3s secrets-encrypt) alongside --protect-kernel-defaults and PodSecurity admission policies.
- Automate zero-downtime minor K3s upgrades using Rancher system-upgrade-controller Plans (upgrading server nodes serially before agent worker pools) while pinning exact patch versions.
