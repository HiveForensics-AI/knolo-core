---
name: raft-storage-and-kms-autounseal
description: Run HA Vault clusters with automated failover and deterministic recovery.
---
# Integrated Raft Autopilot & Cloud KMS Auto-Unseal

## Operational Guidance
- Configure Vault integrated Raft storage with AWS/GCP/Azure KMS autounseal and store recovery key shares offline via Shamir quorum across separate operators.
- Schedule automated vault operator raft snapshot save backups to encrypted object storage and test restore drills quarterly.
