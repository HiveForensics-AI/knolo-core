---
name: apollo-federation-v2-composition-and-keys
description: Prevent broken Apollo Federation supergraph deploys using rover subgraph check in CI, clean @key entity boundaries, and @inaccessible migrations.
---
# Apollo Federation v2 Composition & Schema Governance

## Supergraph Contracts
- Gate every subgraph PR with `rover subgraph check` (composition + breaking-change operations check) so incompatible `@shareable`, `@override`, or `@key` changes never break the composed `supergraph`.
- Always batch `_entities` reference resolvers (`__resolveReference`) with DataLoader per request; unbatched entity resolvers turn a 50-item list into 50 downstream DB/RPC calls per subgraph hop.
- Use `@inaccessible` and `@override(from: ...)` for zero-downtime field ownership transfers between subgraphs.
