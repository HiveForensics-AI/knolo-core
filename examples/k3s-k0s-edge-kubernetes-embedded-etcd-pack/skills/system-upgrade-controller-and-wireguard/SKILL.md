---
name: system-upgrade-controller-and-wireguard
description: Keep edge fleets patched securely over untrusted WAN links.
---
# Declarative Upgrades & Encrypted Flannel WireGuard

## Operational Guidance
- Automate rolling K3s server-first then agent upgrades via Rancher system-upgrade-controller Plans with concurrency: 1 and drain enabled.
- Enable --flannel-backend=wireguard-native to encrypt pod-to-pod traffic across edge links with minimal CPU overhead.
