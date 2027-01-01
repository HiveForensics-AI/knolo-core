---
name: raft-autopilot-and-acl-default-deny
description: Lock down catalog mutations and prevent leader elections from disk stalls.
---
# Raft Autopilot Health & Default-Deny ACL Bootstrapping

## Operational Guidance
- Run 3 or 5 Consul servers on dedicated NVMe volumes with autopilot dead-server cleanup enabled and monitor consul_raft_leader_lastContact.
- Enable acl.default_policy = deny with explicit per-service agent tokens and rotate the bootstrap management token into Vault immediately after initialization.
