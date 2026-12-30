---
name: tls-mutual-auth-and-quorum-recovery
description: Enforce mTLS across Dqlite cluster peers and document offline quorum-loss recovery procedures.
---
# Peer mTLS Isolation & Verified Quorum-Recovery Drills

## Operational Guidance
- Require mutual TLS certificates pinned to an internal cluster CA on all Dqlite inter-node Raft ports so unauthorized LAN hosts cannot inject Raft RPCs or read replicated SQLite pages.
- Maintain tested backup snapshots of the Dqlite data directory and practice single-node emergency recovery in staging so operators know exact steps if permanent majority hardware loss occurs.
