---
name: pekko-split-brain-resolver-and-quorum
description: Prevent dual-shard corruption in Apache Pekko/Akka clusters by enabling Split Brain Resolver keep-majority and CoordinatedShutdown.
---
# Pekko / Akka Split Brain Resolver & Quorum Safety

## Cluster Membership Rules
- Always enable the built-in Split Brain Resolver (`pekko.cluster.downing-provider-class = "org.apache.pekko.cluster.sbr.SplitBrainResolverProvider"`, `active-strategy = keep-majority` with odd node counts or `lease-majority` for even/K8s clusters) in `pekko` / Akka clusters; running Cluster Sharding or Cluster Singleton without SBR guarantees duplicate entities during network partitions.
- Never use custom naive auto-downing scripts.
- Rely on `CoordinatedShutdown` (aligned with Kubernetes `terminationGracePeriodSeconds`) so leaving nodes hand off shards cleanly before terminating the JVM.
