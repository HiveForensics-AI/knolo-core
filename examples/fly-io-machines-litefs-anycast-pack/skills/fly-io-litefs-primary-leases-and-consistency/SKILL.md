---
name: fly-io-litefs-primary-leases-and-consistency
description: Operate LiteFS distributed SQLite safely on Fly.io using static primary pinning or Consul leases, WAL checkpoint hygiene, and TXID cookies for read-your-writes.
---
# LiteFS Primary Leases & Consistency

## Distributed SQLite Rules
- Restrict LiteFS **primary candidates** (`candidate: true`) strictly to machines in your primary region (with `candidate: false` on edge read-only replicas) so write leadership never hops randomly across oceans.
- Propagate the LiteFS transaction ID (`TXID`) via a short-lived cookie/header after mutations (using `litefs-proxy` or checking `.litefs.pos`) so a user redirected immediately to a local read replica waits milliseconds for that TXID and always sees their own writes.
- Never bypass the LiteFS FUSE mount directory (`/litefs/app.db`) when writing to SQLite—bypassing FUSE skips LTX replication frames and corrupts replicas.
