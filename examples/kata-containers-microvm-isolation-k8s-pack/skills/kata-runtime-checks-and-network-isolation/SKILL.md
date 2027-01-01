---
name: kata-runtime-checks-and-network-isolation
description: Validate host hardware isolation readiness and combine VM boundaries with NetworkPolicies.
---
# kata-runtime Check Diagnostics & Strict CNI Policies

## Operational Guidance
- Run kata-runtime check on worker nodes during provisioning to confirm VT-x/AMD-V, vhost-vsock, and hugepages availability.
- Pair Kata Containers kernel isolation with strict Cilium/Calico egress NetworkPolicies blocking RFC1918 and cloud metadata IPs.
