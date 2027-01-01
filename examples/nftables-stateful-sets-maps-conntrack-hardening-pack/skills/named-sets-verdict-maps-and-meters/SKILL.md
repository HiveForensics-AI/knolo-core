---
name: named-sets-verdict-maps-and-meters
description: Replace hundreds of linear iptables rules with O(1) nftables hash sets and per-IP meters.
---
# Named Timeout Sets, Verdict Maps & Dynamic Rate Limiting

## Operational Guidance
- Use named sets with flags timeout (e.g., element expiration 1h) updated dynamically via nft add element for automated abuse blocking without reloading the full ruleset.
- Apply per-source-IP meters (meter ssh_limit { ip saddr limit rate 6/minute burst 10 packets }) to throttle SYN/SSH/HTTP floods in-kernel.
