---
name: streaming-sql-windows-and-watermarks
description: Author bounded Arroyo SQL TUMBLE/HOP/SESSION windows and explicit event-time watermark expressions.
---
# Bounded Streaming SQL Windows & Event-Time Watermarks

## Operational Guidance
- Define explicit event_time columns and WATERMARK FOR expressions with realistic lateness bounds on Kafka/Kinesis source tables so Arroyo closes tumbling, sliding, and session windows promptly without holding unbounded state.
- Avoid unbounded streaming-to-streaming joins without time-interval predicates (BETWEEN a.ts - INTERVAL '10 minutes' AND a.ts + INTERVAL '10 minutes') so join state TTLs expire old keys automatically.
