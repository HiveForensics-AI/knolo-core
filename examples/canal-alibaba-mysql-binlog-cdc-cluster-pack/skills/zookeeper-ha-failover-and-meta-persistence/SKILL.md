---
name: zookeeper-ha-failover-and-meta-persistence
description: Back Canal Server HA instances with ZooKeeper so binlog cursor positions survive failover cleanly.
---
# ZooKeeper Active-Standby HA & Binlog Cursor Durability

## Operational Guidance
- Deploy two or more Canal Server nodes per destination using canal.instance.meta.mode=zookeeper so active instance failover resumes immediately from the last committed binlog/GTID offset without duplicating whole tables.
- Require MySQL binlog_format=ROW, binlog_row_image=FULL, and a dedicated slaveId unique across every Canal instance and real MySQL replica.
