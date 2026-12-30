# Nautobot Network Automation Platform, SSoT Sync Jobs, GraphQL Inventory & Celery Worker Scaling Knowledge Pack

Original Apache-2.0 engineering runbook covering Nautobot Single Source of Truth (SSoT) DiffSync jobs, Git Data Sources, GraphQL Ansible/Nornir queries, and PostgreSQL HA.

## Included Skills
- `ssot-diffsync-dryrun-and-idempotency` - Idempotent SSoT DiffSync Jobs & Dry-Run Change Previews
- `git-data-sources-and-golden-config` - Git-Backed Golden Config Templates & Compliance Audits
- `graphql-saved-queries-and-celery-scaling` - Saved GraphQL Inventory Queries & Celery Worker Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: adae2e5eaea0efecef4f88bae96909633eb453fc87a01d1c9ef7d741123a078c`)
- Verified `stateRoot`: `sha256-bd21deff63f3d010acf54522d13bab9559edab589844eee34db6ed9cd4eb59fd`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nautobot-network-automation-ssot-jobs-pack/build.mjs
node examples/nautobot-network-automation-ssot-jobs-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
