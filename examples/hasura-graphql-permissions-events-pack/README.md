# Hasura Row/Column RBAC, Event Trigger Retries & Read-Replica Routing Knowledge Pack

Production Hasura GraphQL Engine engineering for declarative row/column permissions, allowlists, reliable event triggers, and connection pooling.

## Included Skills
- `hasura-rbac-allowlists-and-depth-limits` - Row/Column Permissions, Allowlist Enforcement & Query Depth/Node Limits
- `hasura-event-triggers-and-idempotency` - Transactional Event Triggers, Idempotent Webhooks & hdb_catalog Pruning
- `hasura-metadata-gitops-and-db-pooling` - CLI Metadata GitOps, PgBouncer Pool Alignment & Read-Replica Routing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f536ebca804393912af73f7da03e5f4a9f8b17dbf0d68335182b7a46126ccc18`)
- Verified `stateRoot`: `sha256-2bef68d61519539ce6788fa09aaa6ca34784b34a157bd03e28c5964c7132aae3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/hasura-graphql-permissions-events-pack/build.mjs
node examples/hasura-graphql-permissions-events-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
