# Consumer Group Hygiene & Zero-Downtime Rolling Upgrades

## Safe Operations & Rebalance Control
- Enable `partition.assignment.strategy=CooperativeStickyAssignor` on Kafka clients so rolling consumer deploys do not trigger stop-the-world partition revocations.
- During broker patching, put one node at a time into maintenance mode (`rpk cluster maintenance enable <node-id>`) to gracefully transfer Raft leadership away before stopping the service, and verify `rpk cluster health` reports zero under-replicated partitions before proceeding.\n