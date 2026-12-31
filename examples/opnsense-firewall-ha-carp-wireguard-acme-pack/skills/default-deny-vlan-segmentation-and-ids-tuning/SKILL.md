---
name: default-deny-vlan-segmentation-and-ids-tuning
description: Enforce default-deny inter-VLAN policies with URL/ASN aliases and tune Suricata IPS only on verified NIC drivers.
---
# Inter-VLAN Micro-Segmentation & Suricata IPS Safety

## Operational Guidance
- Restrict management UI and SSH access strictly to a dedicated management VLAN or WireGuard VPN interface (never exposed on WAN) with hardware 2FA/TOTP enabled.
- Before enabling Suricata IPS inline mode (netmap), verify NIC hardware support, disable hardware VLAN/TSO/LRO offloading, and stage rules in IDS alert-only mode first.
