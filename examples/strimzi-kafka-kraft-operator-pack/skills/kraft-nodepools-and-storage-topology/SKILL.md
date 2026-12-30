---
name: kraft-nodepools-and-storage-topology
description: Separate dedicated KRaft controller and broker KafkaNodePools with rack awareness and JBOD volumes.
---
# Strimzi KafkaNodePool KRaft Separation & Rack Awareness

## Operational Guidance
- Run 3 dedicated KRaft controller replicas in a separate KafkaNodePool (roles: controller) from broker pools (roles: broker) so heavy partition I/O never starves metadata quorum heartbeats.
- Configure spec.kafka.rack.topologyKey to topology.kubernetes.io/zone alongside min.insync.replicas=2 and default.replication.factor=3 so a single-zone failure never interrupts writes.
