# Alibaba Canal MySQL Binlog CDC, ZooKeeper HA Cluster, Otter/Kafka Adapter & Position Recovery Knowledge Pack

Original Apache-2.0 engineering runbook covering Alibaba Canal MySQL ROW binlog parsing, ZooKeeper active-standby failover, RocketMQ/Kafka MQ partitioning, and memory ring-buffer tuning.

## Included Skills
- `zookeeper-ha-failover-and-meta-persistence` - ZooKeeper Active-Standby HA & Binlog Cursor Durability
- `kafka-rocketmq-partition-hash-and-ddl-filtering` - Primary-Key Partition Hashing & Table Regex Filtering
- `ring-buffer-memory-and-prometheus-lag-alerts` - Ring-Buffer Memory Sizing & Binlog Delay Alerting

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b24d61401edfd9ec1fa49c7ae2b2de9e15acc7e3d6da9c1bffee61ca64d3b13b`)
- Verified `stateRoot`: `sha256-85a181dc9bd84fe5a214805fa43913c2d24df4aeca9ac1d04904d7fa510e8638`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/canal-alibaba-mysql-binlog-cdc-cluster-pack/build.mjs
node examples/canal-alibaba-mysql-binlog-cdc-cluster-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
