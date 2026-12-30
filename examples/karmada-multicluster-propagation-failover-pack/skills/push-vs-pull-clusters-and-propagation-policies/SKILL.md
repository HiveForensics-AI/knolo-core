---
name: push-vs-pull-clusters-and-propagation-policies
description: Select Karmada Push or Pull cluster registration cleanly and author explicit PropagationPolicy replica strategies.
---
# Karmada Push vs Pull Registration & PropagationPolicy Design

## Operational Guidance
- Use Karmada Pull mode (karmada-agent running inside member clusters) for private VPC, edge, or firewall-restricted clusters so the Karmada control plane never requires inbound kube-apiserver credentials into member networks.
- Choose PropagationPolicy replicaSchedulingType explicitly: Duplicated for regional active-active services needing identical replica floors per cluster, and Divided (Aggregated or Weighted) for elastic burst capacity.
