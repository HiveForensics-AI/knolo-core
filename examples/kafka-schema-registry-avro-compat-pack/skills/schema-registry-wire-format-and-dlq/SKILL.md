---
name: schema-registry-wire-format-and-dlq
description: Prevent poison-pill Kafka consumer loops on malformed schema headers and insulate runtime availability from Schema Registry blips via client caching.
---
# Wire Format, Poison-Pill DLQ & Resilience

## Runtime Operations
- Verify producers write the standard 5-byte Schema Registry wire prefix (`0x00` magic byte + 4-byte big-endian schema ID) and wrap consumer deserializers in `ErrorHandlingDeserializer` routing bad payloads to a Dead-Letter Topic instead of crash-looping consumer groups.
- Keep in-memory client schema ID caches enabled (`max.schemas.per.subject`) so a brief Schema Registry restart does not halt active Kafka message consumption for already-known schema IDs.
- Run Schema Registry in HA (2+ nodes) backed by a dedicated `_schemas` Kafka topic with `cleanup.policy=compact`, `replication.factor=3`, and `partitions=1`.
