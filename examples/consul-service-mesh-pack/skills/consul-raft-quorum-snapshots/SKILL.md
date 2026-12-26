# Consul Server Raft Quorum & Automated Snapshots

## Operational Rules
- Deploy an odd number of Consul servers (3 or 5) across distinct availability zones with dedicated low-latency NVMe disks for `data_dir`; never run 2 or 4 servers or co-locate heavy batch workloads on Raft leaders.
- Set `raft_multiplier` appropriately (1 for bare-metal/low-latency VPC, 2–3 for jittery cloud environments) and monitor `consul.raft.leader.lastContact` and `consul.raft.apply` for consensus strain.
- Schedule continuous `consul snapshot save` backups to encrypted off-cluster object storage and verify restores with `consul snapshot inspect`.
- Always remove failed or retiring server nodes gracefully with `consul leave` or `consul operator raft remove-peer` so Raft voter sets stay clean.

## Verification Checklist
- Run `consul operator raft list-peers` and confirm all expected voters are healthy with one stable leader.
- Verify automated snapshot archives pass `consul snapshot inspect` cleanly.\n