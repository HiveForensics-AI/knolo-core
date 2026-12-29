# Consumer Lag Triage and Safe Offset Recovery

High consumer lag requires distinguishing partition imbalance, downstream saturation, and rebalance churn before scaling replicas.

## Diagnosing root cause quickly

- Inspect per-partition lag (`kafka-consumer-groups.sh --describe --group <id>`): if only 1 of 32 partitions lags, check for hot-key skew (null/constant partition key) or a stuck retry loop on a single poison message — adding more consumers cannot help beyond `num_partitions`.
- Check `auto.offset.reset`: use `earliest` for lossless pipelines and `latest` ONLY for ephemeral real-time metrics; verify `offsets.retention.minutes` (default 7 days) so idle consumer groups do not silently lose committed offsets and jump unexpectedly on restart.

## Executing safe offset resets

- Always stop ALL active consumers in the group before running `kafka-consumer-groups.sh --reset-offsets` (`--to-datetime`, `--to-offset`, or `--shift-by`).
- ALWAYS run with `--dry-run` first to verify exact target offsets per partition before passing `--execute`, and record the pre-reset offsets so rollback remains deterministic.
