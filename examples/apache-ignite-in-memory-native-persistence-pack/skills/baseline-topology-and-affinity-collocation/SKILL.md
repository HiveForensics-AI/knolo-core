---
name: baseline-topology-and-affinity-collocation
description: Prevent unintended full-cluster rebalancing and keep distributed SQL joins local.
---
# Baseline Topology Governance & Affinity Key Collocation

## Operational Guidance
- Manage persistent cluster membership explicitly via control.sh --baseline instead of enabling blind auto-adjustment during brief node reboots.
- Define @AffinityKeyMapped collocation keys on related parent/child caches so distributed SQL joins execute locally without expensive cross-node broadcasts.
