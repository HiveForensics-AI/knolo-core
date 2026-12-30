---
name: ovn-network-acls-and-oci-images
description: Isolate Incus project tenants with OVN network ACLs and run pinned OCI registries safely.
---
# OVN Tenant Network ACLs & Pinned OCI Runtime Hygiene

## Operational Guidance
- Partition teams into separate Incus projects with restricted.containers.nesting=block and explicit OVN network ACL ingress/egress rules so compromised instances cannot probe host management bridges.
- Pin OCI application containers in Incus by immutable image digest rather than mutable latest tags, and pair them with non-root UID mapping and memory.enforce=hard limits.
