---
name: unbound-hardening-and-serve-expired
description: Deliver resilient low-latency recursive DNS with strict cryptographic validation.
---
# Unbound DNSSEC Validation, QNAME Minimization & Serve-Expired

## Operational Guidance
- Enable Unbound auto-trust-anchor-file for DNSSEC validation, qname-minimisation: yes, prefetch: yes, and serve-expired: yes with serve-expired-ttl caps so transient upstream outages do not break resolution.
- Size msg-cache-size and rrset-cache-size (2:1 ratio) with num-threads and so-reuseport: yes matched to host CPU cores.
