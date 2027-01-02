---
name: etcd-snapshot-restore-kms
description: Taking verified etcdctl snapshots, rotating KMSv2 encryption providers, and executing clean cluster restores.
---

# etcd Encrypted Snapshots, KMSv2 Secret Rotation & Restore Drills

## Backup & Restore Playbook
- Schedule periodic etcdctl snapshot save verified immediately with etcdutl snapshot status, and store snapshots encrypted alongside EncryptionConfiguration key metadata.
- When restoring, run etcdutl snapshot restore with identical --initial-cluster and fresh --initial-cluster-token across all members simultaneously so stale WAL files cannot rejoin and diverge.
