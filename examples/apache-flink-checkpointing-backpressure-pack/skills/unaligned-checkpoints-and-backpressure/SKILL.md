# Flink Checkpointing Under Heavy Backpressure

## Enabling UnalignedCheckpoints Safely
Under sustained downstream backpressure, aligned checkpoint barriers queue behind in-flight buffers and cause repeated checkpoint timeouts.
- Enable `execution.checkpointing.unaligned.enabled: true` (`UnalignedCheckpoints`) paired with `execution.checkpointing.aligned-checkpoint-timeout: 30s` so healthy runs keep lightweight aligned checkpoints and fall back to unaligned barriers only when backpressure stalls alignment.
- Set `execution.checkpointing.min-pause` >= 50% of `execution.checkpointing.interval` so back-to-back checkpoints never starve stream processing threads.
- Monitor `checkpointAlignmentTime` and `outPoolUsage` to distinguish genuine sink bottlenecks from RocksDB compaction stalls.\n