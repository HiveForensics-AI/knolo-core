---
name: cilium-network-policy-dns-egress
description: Lock down pod egress cleanly by identity and DNS name instead of brittle IP lists.
---
# Default-Deny CiliumNetworkPolicy & toFQDNs Egress Rules

## Operational Guidance
- Pair default-deny egress policies with explicit toEndpoints (kube-dns on UDP/53 with matchPattern) and toFQDNs rules so compromised pods cannot exfiltrate data to arbitrary IPs.
- Verify active policy verdicts with hubble observe --verdict DROPPED before switching namespaces from audit to enforce mode.
