---
name: veth-bridge-and-networkd-integration
description: Attach nspawn containers cleanly to dedicated bridge VLANs without exposing host interfaces.
---
# Virtual Ethernet Bridges & systemd-networkd Isolation

## Operational Guidance
- Use VirtualEthernet=yes paired with Bridge=br-containers and explicit nftables forwarding policies rather than sharing the host network namespace.
- Manage container lifecycle declaratively with machinectl start/enable/poweroff and inspect live sockets via machinectl status.
