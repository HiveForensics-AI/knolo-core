---
name: hardware-crds-and-bmc-rufio-isolation
description: Model bare-metal servers declaratively with Tinkerbell Hardware and Rufio Machine CRDs on isolated BMC VLANs.
---
# Declarative Hardware CRDs & Out-of-Band BMC Isolation

## Operational Guidance
- Keep BMC/IPMI/Redfish management interfaces strictly on an isolated out-of-band VLAN reachable only by Tinkerbell Rufio controllers, storing BMC credentials inside namespace-scoped Kubernetes Secrets.
- Populate Tinkerbell Hardware CRDs deterministically from NetBox/DCIM inventory (exact MAC addresses, static IPs, disk device paths, netboot flags) so Smee/Boots serves iPXE strictly to known registered MACs.
