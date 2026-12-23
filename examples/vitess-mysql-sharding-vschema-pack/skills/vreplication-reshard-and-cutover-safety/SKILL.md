# VReplication MoveTables, Reshard & VDiff2 Verification

## Safe Zero-Downtime Shard Splits
- Before executing `SwitchTraffic` on any `MoveTables` or `Reshard` workflow, run `VDiff2` (`vdiff create` / `vdiff show`) until it reports `State: completed` with zero row discrepancies across all target shards.
- Keep reverse VReplication enabled automatically during `SwitchTraffic` so you retain an instant, data-loss-free `ReverseTraffic` rollback window while observing application latency and error metrics.
- Tune `vreplication_copy_phase_duration` and tablet throttler thresholds (`--throttle_threshold`) so background shard-copy I/O never starves primary OLTP replication lag.\n