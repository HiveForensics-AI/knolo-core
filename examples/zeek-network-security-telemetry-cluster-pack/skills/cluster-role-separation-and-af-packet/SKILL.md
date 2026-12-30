---
name: cluster-role-separation-and-af-packet
description: Separate Zeek logger, manager, proxy, and AF_PACKET worker processes to eliminate manager I/O bottlenecks.
---
# Zeek Cluster Role Separation & Dedicated Logger Processes

## Operational Guidance
- Always configure a dedicated Zeek logger node (separate from the manager) in node.cfg and use the af_packet plugin with RSS queue pinning (lb_procs matching NIC queues) so disk log writes never stall cluster coordination.
- Set Site::local_nets accurately in networks.cfg so Zeek conn.log, dns.log, and ssl.log classify internal vs external directional traffic and detect lateral movement cleanly.
