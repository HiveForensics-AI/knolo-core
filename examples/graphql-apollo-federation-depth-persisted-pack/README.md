# GraphQL & Apollo Federation Query Complexity Limits, Persisted Queries & DataLoader Pack

Original Apache-2.0 engineering runbook covering GraphQL persisted-query allowlists, depth/complexity cost caps, DataLoader N+1 batching, and subgraph timeouts.

## Included Skills
- `persisted-queries-and-complexity-caps` - Persisted Query Allowlists & Depth/Cost Query Guardrails
- `federation-subgraph-timeouts-and-caching` - Federation Subgraph Timeouts & Entity Cache Headers

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f19f93f88f05de53b460e877721f4449a8e3676f4f7dee3b90aa4096774b6124`)
- Verified `stateRoot`: `sha256-ce20b646c7c3fe5a92fc8e4168e6b69b20eb8b8259e31231a5777b8ccae98ba0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/graphql-apollo-federation-depth-persisted-pack/build.mjs
node examples/graphql-apollo-federation-depth-persisted-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
