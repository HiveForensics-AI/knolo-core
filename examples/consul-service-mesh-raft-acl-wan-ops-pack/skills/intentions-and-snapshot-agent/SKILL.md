---
name: intentions-and-snapshot-agent
description: Control east-west service communication and preserve KV/catalog recoverability.
---
# Zero-Trust Service Intentions & Automated Raft Snapshots

## Operational Guidance
- Enforce default-deny Consul Connect Intentions at L4/L7 so services only accept mTLS traffic from declared upstream callers.
- Run consul snapshot agent continuously to S3 with periodic restore tests against an isolated staging cluster.
