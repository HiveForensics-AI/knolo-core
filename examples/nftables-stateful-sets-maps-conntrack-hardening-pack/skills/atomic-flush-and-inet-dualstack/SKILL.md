---
name: atomic-flush-and-inet-dualstack
description: Eliminate race windows during firewall reloads and unify IPv4/IPv6 policies cleanly.
---
# Atomic Ruleset Reloads & Dual-Stack inet Family

## Operational Guidance
- Start /etc/nftables.conf with flush ruleset inside a single atomic nft -f transaction and use table inet filter so IPv4 and IPv6 share one audited policy.
- Validate every firewall edit offline with nft -c -f /etc/nftables.conf and arm a rollback systemd timer before applying remote SSH-facing rule changes.
