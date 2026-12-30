---
name: kafka-delta-connectors-and-backfill
description: Configure Feldera Kafka, Debezium CDC, and Delta Lake connectors with explicit start offsets and schema typing.
---
# Typed Kafka/Debezium CDC & Delta Lake Connector Operations

## Operational Guidance
- Pair Feldera Debezium JSON/Avro input connectors with explicit primary keys and CDC envelope formats so upstream PostgreSQL/MySQL INSERT, UPDATE, and DELETE events maintain exact relational view consistency.
- Use Feldera Delta Lake or Iceberg table connectors for historical backfill bootstrap followed seamlessly by live Kafka tail ingestion inside one unified SQL pipeline.
