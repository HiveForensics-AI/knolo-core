---
name: account-isolation-and-leafnode-hubs
description: Extend core NATS clusters safely to remote edge sites over intermittent links.
---
# Multi-Tenant Account JWT Isolation & Edge Leafnodes

## Operational Guidance
- Enforce NATS decentralized JWT accounts with explicit JetStream memory/disk quotas and subject exports/imports between teams.
- Connect remote sites via NATS leafnodes with local JetStream mirrors or sources so edge producers buffer seamlessly during WAN outages.
