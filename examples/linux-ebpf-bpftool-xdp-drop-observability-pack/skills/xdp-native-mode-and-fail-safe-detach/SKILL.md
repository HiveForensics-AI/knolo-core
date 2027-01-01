---
name: xdp-native-mode-and-fail-safe-detach
description: Drop volumetric DDoS packets before sk_buff allocation without locking yourself out of hosts.
---
# XDP Native Driver Mode, Link Pinning & Safe Detach

## Operational Guidance
- Verify NIC driver native XDP support before deploying XDP_DROP filters (avoiding slow skb generic mode in production) and attach via bpf_link pinned under /sys/fs/bpf/.
- Always test XDP filters with a timed auto-detach safety wrapper and whitelist management SSH/BGP prefixes in a pinned LPM trie map.
