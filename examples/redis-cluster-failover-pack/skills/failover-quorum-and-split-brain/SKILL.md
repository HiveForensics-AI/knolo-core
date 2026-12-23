# Failover Elections and Minimizing Split-Brain Write Loss

Redis replication is **asynchronous** by default: an isolated primary can keep accepting writes for `cluster-node-timeout` milliseconds AFTER the rest of the cluster has already elected its replica as the new primary, discarding every write sent to the stale primary when it rejoins.

## Bounding stale-primary write windows

- Always deploy at least **3 primary shards** (an odd number across distinct failure domains / availability zones), each paired with at least 1 replica placed in a DIFFERENT zone so losing an entire AZ preserves master majority (`floor(M/2) + 1`) needed to authorize replica promotion!
- Configure `min-replicas-to-write 1` AND `min-replicas-max-lag 10` on primaries: if a primary loses contact with its replicas for more than 10 seconds during a partition, it refuses new writes instead of silently accepting writes that will be lost upon rejoin.
- Size `cluster-node-timeout` carefully (typically `5000`–`15000` ms): too low (`< 2000ms`) causes spurious failovers during brief GC/fork pauses; too high delays recovery during real host deaths.
