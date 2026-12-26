# Dragonfly Forkless DFS Snapshots & Replication Recovery

## Operational Rules
- Use Dragonfly's native forkless `DFS` snapshot format (`--dbfilename=dump`) instead of legacy single-file RDB when snapshotting large datasets so saves run concurrently without copy-on-write memory spikes.
- Schedule periodic snapshots via `--snapshot_cron` onto dedicated NVMe volumes or S3-backed storage and test restore latency against cluster RTO targets.
- Pin TLS and ACL rules (`--requirepass` or ACL files) on both client ports and replica links, and isolate the `--admin_port` onto an internal management network.
- Monitor replica sync state (`INFO REPLICATION`) during failovers to ensure full-sync transfers finish before promoting a replica to primary.

## Verification Checklist
- Verify the latest DFS snapshot directory loads cleanly into a disposable verification instance.
- Confirm `INFO REPLICATION` shows `master_link_status:up` and zero sustained replication lag.\n