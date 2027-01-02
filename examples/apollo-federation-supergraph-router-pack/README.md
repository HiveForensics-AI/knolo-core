# Apollo Federation v2 Subgraph Contracts, Entity Keys & Router Query Plans Knowledge Pack

Federated GraphQL architecture patterns for Apollo Federation v2 subgraph composition checks, @key entity resolvers, query-plan fanout control, and Router hardening.

## Included Skills
- `apollo-federation-v2-composition-and-keys` - Rover Composition Checks, @key/@shareable Hygiene & Zero-Downtime Contracts
- `apollo-router-query-plans-and-limits` - Query Plan Auditing, Persisted Queries (APQ/PQ) & Subgraph Timeout Budgets
- `apollo-router-auth-header-propagation` - Router JWT Verification, Header Allowlist Propagation & Subgraph mTLS

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e03f3a665d04d7946a51b45ae1de2e686bfa5fdf87f22b148e0bb520a3309edd`)
- Verified `stateRoot`: `sha256-a035db2752b1a1f01ec129df8a7c4c2a44d8056b1765be382db65ee045cb8974`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apollo-federation-supergraph-router-pack/build.mjs
node examples/apollo-federation-supergraph-router-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
