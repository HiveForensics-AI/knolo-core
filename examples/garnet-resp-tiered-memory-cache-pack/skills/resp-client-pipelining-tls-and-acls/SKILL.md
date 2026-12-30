---
name: resp-client-pipelining-tls-and-acls
description: Harden Garnet with ACL users, TLS 1.3, and batched client pipelining to unlock multi-core throughput.
---
# ACL Authentication, TLS & Multi-Core Pipelining

## Operational Guidance
- Disable default unauthenticated access using --auth ACL --acl-file with per-service key-prefix and command rules, bind Garnet to private subnets with --cert-file-name TLS, and disable dangerous admin commands for app users.
- Use RESP3 clients with pipelining and connection pools aligned to Garnet's network thread count (--max-threads) so cross-core lock contention stays minimal under high concurrency.
