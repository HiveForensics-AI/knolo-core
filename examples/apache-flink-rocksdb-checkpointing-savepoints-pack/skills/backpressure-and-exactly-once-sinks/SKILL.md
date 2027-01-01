---
name: backpressure-and-exactly-once-sinks
description: Maintain checkpoint completion under transient downstream stalls.
---
# Unaligned Checkpoints & Two-Phase Commit Sink Hygiene

## Operational Guidance
- Set execution.checkpointing.aligned-checkpoint-timeout before falling back to unaligned checkpoints during temporary Kafka/sink backpressure.
- Match KafkaSink transaction.timeout.ms to checkpoint interval and broker transaction.max.timeout.ms for leak-free exactly-once delivery.
