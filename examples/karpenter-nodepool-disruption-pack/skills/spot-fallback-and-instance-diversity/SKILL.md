# Spot Interruption Handling & Instance Diversity

## Avoiding Capacity-Not-Available Outages
- Never pin a Spot `NodePool` to a single instance type; allow a broad set of generations and families (e.g. `c6i`, `c7i`, `m6i`, `m7i`, `r6i`) across multiple AZs so Karpenter's `price-capacity-optimized` allocator avoids volatile Spot pools.
- Pair a higher-`weight` Spot `NodePool` with a lower-`weight` On-Demand fallback `NodePool` and wire AWS SQS Spot Interruption + Rebalance queues so Karpenter drains nodes gracefully within the 2-minute warning window.\n