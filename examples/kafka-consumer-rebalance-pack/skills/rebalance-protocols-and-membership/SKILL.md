# Kafka Consumer Rebalance Protocols and Static Membership

Legacy eager rebalances (`RangeAssignor`, `RoundRobinAssignor`) revoke ALL partitions across ALL consumers on every membership change, causing stop-the-world processing pauses.

## Eliminating stop-the-world pauses

- Switch classic consumer groups to `partition.assignment.strategy=org.apache.kafka.clients.consumer.CooperativeStickyAssignor` (upgrading in two rolling steps: first advertise both old + cooperative assignors, then remove the old assignor once all instances roll).
- On Kafka 4.0+ (KIP-848), adopt `group.protocol=consumer` so the broker coordinator computes incremental assignments server-side without client-side leader election rounds.

## Static group membership during rolling restarts

- Assign a stable `group.instance.id` (for example StatefulSet pod ordinal) paired with a tuned `session.timeout.ms` (e.g., `45000`–`120000` ms) so a quick pod restart or rolling deploy reclaims the exact same partition assignment without triggering a group-wide rebalance.
- Ensure no two live pods ever share the same `group.instance.id`, because the second member fences the first with `FencedInstanceIdException`.
