# GraphQL Query Complexity Limits, DataLoader Batching & Federation Safety Knowledge Pack

Apache-2.0 API engineering pack for GraphQL query depth/cost budgets, per-request DataLoader N+1 batching, persisted queries, and schema federation contracts.

## Included Skills
- `graphql-depth-cost-persisted` - GraphQL QueryCostBudget, Alias Caps & Persisted Operations
- `graphql-dataloader-request-scope` - GraphQL Per-Request DataLoader Scoping & Relay Cursor Pagination
- `graphql-authz-federation-contracts` - GraphQL Field-Level Authorization & Federation Subgraph Contracts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0b6e1c862e5dfd411d7a84bc9d11734f73ab60c7559d02968664c206390901b4`)
- Verified `stateRoot`: `sha256-b74d3840520b42548dc41e6778c4bee62fc0e1bb6ddf3b915be6fc531486cd5e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/graphql-depth-dataloader-federation-pack/build.mjs
node examples/graphql-depth-dataloader-federation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
