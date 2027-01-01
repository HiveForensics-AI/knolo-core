---
name: client-splay-and-ohai-plugin-pruning
description: Prevent thundering-herd converges and stop oversized Ohai node objects from bloating Chef Server.
---
# Client Splay Jitter & Ohai Attribute Pruning

## Operational Guidance
- Configure chef-client interval and splay jitter (e.g., 1800s interval + 300s splay) and disable unused Ohai plugins (like Passwd on LDAP hosts) to keep node JSON compact.
- Monitor chef-client exit statuses and converge duration via Chef Automate or custom report handlers.
