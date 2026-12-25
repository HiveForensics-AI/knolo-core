---
name: default-deny-network-policies
description: Apply namespace default-deny ingress/egress NetworkPolicy rules without breaking CoreDNS or probes.
---
# Default-Deny Kubernetes NetworkPolicy & Explicit DNS Egress

## Zero-Trust Namespace Baseline
- Apply a baseline default-deny `NetworkPolicy` (`networkpolicy`) selecting `podSelector: {}` for both `Ingress` and `Egress` in every production namespace before layering additive allow rules.
- Always add an explicit UDP/TCP port 53 egress allow rule targeting `kube-system` CoreDNS pods (using `namespaceSelector` + `podSelector`) so service discovery does not silently blackhole.
- Verify that your active CNI plugin enforces `NetworkPolicy` (e.g., Cilium, Calico, AWS VPC CNI Network Policy); clusters with a non-enforcing CNI silently ignore policy objects.
