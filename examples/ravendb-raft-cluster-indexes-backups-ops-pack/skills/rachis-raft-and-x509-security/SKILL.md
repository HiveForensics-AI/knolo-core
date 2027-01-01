---
name: rachis-raft-and-x509-security
description: Deploy fault-tolerant RavenDB clusters with certificate-authenticated nodes and clients.
---
# 3-Node Rachis Raft Quorum & Mandatory X.509 Security

## Operational Guidance
- Run an odd-numbered RavenDB cluster (3 or 5 nodes) across failure domains with X.509 cluster and client certificates (never unsecured mode in production) and monitor certificate expiry.
- Ensure each node has fast dedicated NVMe storage for Voron data/journal files and verify Raft leader/watcher topology via cluster health endpoints.
