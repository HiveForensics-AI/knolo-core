# Bytebase Database CI/CD, SQL Review Policies, Dynamic Data Masking, Approval Flows & GitOps Operations Pack

Original Apache-2.0 engineering runbook covering Bytebase environment SQL Review policies, GitOps PR schema workflows, ghost/gh-ost online DDL, and dynamic PII masking.

## Included Skills
- `environment-sql-review-policies-and-gitops` - Tiered SQL Review Policies & GitOps Schema Rollouts
- `approval-workflows-and-online-ddl-execution` - Risk-Based Approval Flows & Safe Online DDL Rollouts
- `sql-editor-rbac-and-dynamic-pii-masking` - Least-Privilege SQL Editor & Dynamic Data Masking

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 907ebf887b9184c2f85e3f31b91dbb66d240bbb5b8ba2b9ec6b9aaf3183d9b5a`)
- Verified `stateRoot`: `sha256-4e3c599a86c863f1badc1706b7acda0ccf67594a8b15f75294ef61ed9e65b878`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bytebase-database-cicd-sql-review-masking-pack/build.mjs
node examples/bytebase-database-cicd-sql-review-masking-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
