---
name: smt-ordering-and-schema-evolution
description: Keep Kafka Connect SMTs stateless, lightweight, and compatible with Avro/Protobuf Schema Registry evolution.
---
# Single Message Transform (SMT) Performance & Schema Compatibility

## Transform & Schema Hygiene
- Keep Single Message Transforms purely local and CPU-bound; never perform blocking database or HTTP enrichment inside an SMT.
- Enforce `BACKWARD_TRANSITIVE` compatibility in Schema Registry so sink connectors can deserialize historical partitions after adding optional fields with defaults.
