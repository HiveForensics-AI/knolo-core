---
name: client-tags-and-querylog-retention-hygiene
description: Apply persistent client groups, safe-search rules, and bounded querylog rotation.
---
# Per-Client Filtering & Query Log Retention

## Operational Guidance
- Identify VLAN gateways and static endpoints via persistent clients or RDNS/DHCP leases instead of disabling filtering globally when one service needs an allowlist.
- Cap querylog_interval to 7d-30d and enable anonymize_client_ip when operating shared resolver nodes to keep disk growth and privacy exposure bounded.
