---
name: vault-raft-autopilot-unseal
description: Operating 3/5-node Vault Raft clusters, KMS auto-unseal, Raft Autopilot dead-server cleanup, and encrypted snapshot drills.
---

# Vault Raft Integrated Storage, Auto-Unseal & Snapshot Recovery

## Raft Storage & Disaster Recovery
- Run 3 or 5 Raft voters across failure domains with KMS/HSM auto-unseal and store recovery keys offline in separate custodian vaults.
- Enable Raft Autopilot (cleanup_dead_servers=true, min_quorum=3) and automate hourly vault operator raft snapshot save uploads to immutable versioned object storage.
- Verify snapshots monthly by restoring into an isolated staging cluster and asserting seal status, policy hashes, and secret engine mounts.
