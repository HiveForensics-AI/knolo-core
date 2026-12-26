# Event-Time Watermarks, Partition Idleness & Side Outputs

## Preventing Stuck Event-Time Windows
- When a Kafka topic has idle partitions, Flink holds the global operator watermark at the slowest partition indefinitely. Always attach `.withIdleness(Duration.ofMinutes(2))` to `WatermarkStrategy`.
- Route late events arriving after `allowedLateness` to a dedicated `sideOutputLateData` sink instead of silently dropping financial or telemetry records.
- Use `EXACTLY_ONCE` two-phase commit sinks (Kafka transactional producer) only with `transaction.timeout.ms` greater than max checkpoint duration plus restart window.\n