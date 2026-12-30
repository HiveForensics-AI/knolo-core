---
name: ipam-vrf-prefix-modeling-and-uniqueness
description: Model NetBox Sites, VRFs, VLAN Groups, and Prefixes with enforce_unique to prevent IP/VLAN collisions.
---
# Strict NetBox IPAM Modeling & VRF/Prefix Uniqueness

## Operational Guidance
- Enable enforce_unique on production VRFs and define clear Prefix roles/statuses (container, active, reserved, deprecated) in NetBox so automated CIDR allocations for VPCs, Kubernetes clusters, and PureLB pools never overlap.
- Keep NetBox as the authoritative intended-state Source of Truth (feeding Ansible, OpenTofu, and FRR templates) rather than overwriting NetBox blindly from noisy unverified network scrapes.
