---
name: transaction-vs-session-pool-routing
description: Route short-lived serverless traffic through Supavisor transaction mode while keeping migrations on session mode.
---
# Transaction-Mode Pooling & Migration Session Separation

## Operational Guidance
- Send stateless API and serverless queries through Supavisor transaction pooling (port 6543) to multiplex tens of thousands of client connections onto a bounded PostgreSQL backend pool, while routing schema migrations and LISTEN/NOTIFY clients to session mode (port 5432).
- Verify client driver prepared-statement compatibility under transaction mode (disable unnamed/protocol prepared statements if using older drivers that assume pinned backend sessions).
