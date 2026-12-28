---
name: tgw-appliance-mode-and-symmetric-routing
description: Fix mysterious TCP resets through centralized AWS Network Firewall / Palo Alto inspection VPCs by enabling Transit Gateway Appliance Mode.
---
# Stateful Inspection & Appliance Mode

## Routing Symmetry
- Enable `ApplianceModeSupport: enable` on the Transit Gateway attachment for any centralized **Inspection VPC** running stateful firewalls (AWS Network Firewall, Palo Alto, Fortinet, NAT Gateways)—without Appliance Mode, return packets in a different AZ bypass the original firewall instance and get silently dropped as asymmetric flows.
- Remember TGW charges per-GB data processing (`$0.02/GB`) plus hourly attachment fees: use direct **VPC Peering** (or PrivateLink) between two ultra-high-volume spoke VPCs exchanging petabytes if central inspection is not required.
- Never overlap VPC CIDRs across attached accounts; maintain a centralized IPAM allocation registry.
