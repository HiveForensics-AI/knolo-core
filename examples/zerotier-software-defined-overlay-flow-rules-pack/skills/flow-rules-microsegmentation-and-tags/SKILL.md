---
name: flow-rules-microsegmentation-and-tags
description: Enforce default-deny ZeroTier Flow Rules using signed member tags and capability bits instead of flat allow-all L2 networks.
---
# ZeroTier Flow Rules Micro-Segmentation & Member Tags

## Operational Guidance
- Replace the default allow-all ZeroTier network rule with explicit ethertype filtering (IPv4/IPv6/ARP only), TCP SYN/ACK stateful guards, and tag-based micro-segmentation (e.g., tag role matching prod/admin).
- Keep private networks strictly in Private access control mode requiring explicit member authorization and revoke decommissioned node IDs immediately.
