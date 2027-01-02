---
name: nats-jetstream-security-leafnodes
description: Multi-tenant NATS account isolation, decentralized JWT credentials, and cross-region JetStream Mirrors/Sources.
---

# NATS JetStream Accounts, Leaf Nodes & Mirroring

## Multi-Tenant Account Isolation
- Isolate workloads by NATS Account using NKey/JWT decentralized auth (nsc), enforcing per-account MaxMemoryStore, MaxFileStore, and MaxStreams quotas.
- Scope user permissions with explicit pub.allow / sub.allow subject trees and deny $JS.API.STREAM.DELETE.* for application runtime credentials.

## Edge Leaf Nodes & Read Mirrors
- Use JetStream Mirrors for cross-region read replicas and Sources for hub-and-spoke aggregation from disconnected edge Leaf Nodes.
- Verify TLS client certificates and pinned root CAs on every Leaf Node uplink, and alert on Mirror.Lag growth.
