---
name: least-privilege-vlan-rules-and-dns-resolver
description: Lock down inter-VLAN rules with RFC1918 aliases and configure Unbound DNS Resolver with DNSSEC and pfBlockerNG.
---
# Inter-VLAN Isolation & Hardened Unbound DNS Resolver

## Operational Guidance
- Block access to firewall WebConfigurator/SSH from guest and IoT VLANs using explicit reject rules targeting This Firewall (self) while allowing only DNS (UDP/TCP 53) and required egress.
- Tune pfBlockerNG IP/DNSBL feeds conservatively with memory-checked table sizes (Firewall Maximum Table Entries) so reloads never exhaust kernel pf table limits.
