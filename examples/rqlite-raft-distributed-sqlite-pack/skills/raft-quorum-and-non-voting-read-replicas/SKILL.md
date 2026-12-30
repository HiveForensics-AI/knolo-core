---
name: raft-quorum-and-non-voting-read-replicas
description: Deploy 3- or 5-node rqlite voter clusters and scale regional read throughput with non-voting Raft nodes.
---
# rqlite Raft Voter Sizing & Non-Voting Read Replicas

## Operational Guidance
- Run 3 or 5 voting rqlite nodes across distinct failure domains and attach read-only nodes with -raft-non-voter=true so additional read capacity never increases Raft commit quorum latency.
- Enable inter-node TLS (-node-cert, -node-key, -node-ca-cert) and HTTP auth (-auth) on rqlite clusters so arbitrary LAN peers cannot join Raft or execute raw SQL mutations.
