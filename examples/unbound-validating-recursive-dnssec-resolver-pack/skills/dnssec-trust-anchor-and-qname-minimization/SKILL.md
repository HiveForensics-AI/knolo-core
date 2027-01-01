---
name: dnssec-trust-anchor-and-qname-minimization
description: Enable automated RFC 5011 root trust anchor updates, qname-minimisation, and harden-glue protections.
---
# DNSSEC Trust Anchors & QNAME Minimization

## Operational Guidance
- Configure auto-trust-anchor-file with writable permissions for the unbound user and keep root.hints refreshed via systemd timer.
- Enable qname-minimisation: yes, harden-dnssec-stripped: yes, and use-caps-for-id: yes to reduce query leakage and spoofed response risk.
