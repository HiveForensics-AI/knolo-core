# Snapshot Backups and Disaster Recovery Without Split-Brain

If quorum is permanently lost (for example 2 of 3 members lost simultaneously), NEVER copy raw `member/snap/db` files across hosts or force-rejoin old data directories — restore strictly from a verified snapshot into a fresh cluster token.

## Clean disaster recovery procedure

- Take frequent online snapshots (`etcdctl snapshot save backup.db`) and validate every backup immediately with `etcdutl snapshot status backup.db --write-out=table` (verifying hash, revision, total keys, and size).
- To restore a 3-node cluster from `backup.db`:
  1. Stop ALL old etcd instances and archive/wipe old `--data-dir` directories so stale members can never reconnect and corrupt the restored cluster.
  2. Run `etcdutl snapshot restore backup.db` on EVERY member with its own `--name`, `--initial-advertise-peer-urls`, identical `--initial-cluster` list, and a BRAND-NEW `--initial-cluster-token`!
  3. Start all 3 restored members together, verify `etcdctl endpoint health` and `member list`, and verify kube-apiserver reconnects cleanly.
