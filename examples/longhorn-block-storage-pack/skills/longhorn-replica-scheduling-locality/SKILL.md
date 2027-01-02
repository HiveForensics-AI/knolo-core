# Longhorn Replica Scheduling, Zone Anti-Affinity & Data Locality

## Operational Rules
- Enable `replica-zone-soft-anti-affinity` or strict zone anti-affinity across at least three availability zones so a single zone outage never drops a volume below quorum.
- Reserve dedicated NVMe or SSD disks for Longhorn storage paths and set `storageReservedPercentageForDefaultDisk` conservatively (at least 30 percent) to prevent root-filesystem exhaustion.
- Use `dataLocality: best-effort` for latency-sensitive databases so one replica stays co-located on the workload node while preserving remote replicas for failover.
- Cap `concurrent-replica-rebuild-per-node-limit` to avoid saturating cluster east-west network bandwidth after node replacements.

## Verification Checklist
- Confirm every production volume reports `robustness: healthy` with replicas distributed across distinct nodes and zones.
- Verify disk usage stays below `storageMinimalAvailablePercentage` alerts across all storage nodes.\n