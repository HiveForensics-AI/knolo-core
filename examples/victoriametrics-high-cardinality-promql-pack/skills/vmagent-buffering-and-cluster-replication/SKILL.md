# vmagent Remote-Write Buffering & Cluster Replication

## Resilient Multi-Node Ingestion
- Deploy `vmagent` with `-remoteWrite.tmpDataPath` on local SSD and `-remoteWrite.maxDiskUsagePerURL` bounded below 70% of volume size so temporary upstream outages buffer cleanly without filling root disks.
- In VictoriaMetrics Cluster, set `-replicationFactor=2` on `vminsert` and `-dedup.minScrapeInterval` on `vmselect` (matching the shortest scrape interval) so duplicate samples from replicated writes or HA `vmagent` pairs deduplicate deterministically.
- Never point `vminsert` at fewer than `2 * replicationFactor - 1` `vmstorage` nodes if you expect automatic failover during rolling upgrades.\n