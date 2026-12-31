# Lightdash Self-Hosted BI over dbt Metrics, CLI Preview Environments, Warehouse Query Caching & SSO RBAC Pack

Original Apache-2.0 engineering runbook covering Lightdash dbt YAML metrics, ephemeral PR preview projects, PostgreSQL/Redis caching, and scheduled Slack/email delivery hygiene.

## Included Skills
- `dbt-metric-governance-and-pr-previews` - Declarative dbt Metric Governance & PR Preview Projects
- `warehouse-credentials-and-query-result-caching` - Read-Only Warehouse Credentials & Query Caching Controls
- `oidc-sso-user-attributes-and-row-level-security` - OIDC SSO & User-Attribute Row-Level Security

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a409ba3a898c1fdd31f27832927ece72ea7c05a49cc9745d82ada7393112d062`)
- Verified `stateRoot`: `sha256-59ac0185046e19b8c8ab784ad82598643957524a6223890cd2f3570e2fcdea44`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/lightdash-dbt-semantic-bi-selfhosted-pack/build.mjs
node examples/lightdash-dbt-semantic-bi-selfhosted-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
