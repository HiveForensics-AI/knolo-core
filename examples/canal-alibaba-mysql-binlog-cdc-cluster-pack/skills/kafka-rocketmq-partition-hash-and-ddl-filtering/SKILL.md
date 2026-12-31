---
name: kafka-rocketmq-partition-hash-and-ddl-filtering
description: Use Canal MQ dynamicTopic + partitionHash by primary key so consumer updates stay strictly ordered.
---
# Primary-Key Partition Hashing & Table Regex Filtering

## Operational Guidance
- Configure canal.mq.partitionHash with explicit primary key fields (db\.table:id) and canal.instance.filter.regex scoped only to target business tables so bulk archive/temp tables never saturate Kafka brokers.
- Enable canal.mq.flatMessage=true when downstream Flink/Spark/ClickHouse sinks expect lightweight JSON payloads rather than protobuf entry batches.
