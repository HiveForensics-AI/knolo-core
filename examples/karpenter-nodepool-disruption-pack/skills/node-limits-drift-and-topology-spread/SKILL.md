# NodePool Limits, Drift Control & Topology Spread

## Guarding Against Runaway Autoscaling
- Always set hard `spec.limits.cpu` and `spec.limits.memory` caps on every `NodePool` to bound blast radius from misconfigured HPA loops or crash-looping DaemonSets.
- Pin `EC2NodeClass` `amiSelectorTerms` to vetted AMI aliases/IDs rather than unpinned latest tags if you want controlled rollout windows for kernel/AMI drift.
- Combine `topologySpreadConstraints` (`topology.kubernetes.io/zone`) with realistic pod CPU/memory `requests` so Karpenter bin-packs accurately without causing node memory pressure.\n