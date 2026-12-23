# PgBouncer Transaction Pooling & Prepared Statements Pack

An original Apache-2.0 Knowledge Pack for PostgreSQL and backend agents configuring PgBouncer transaction pooling, protocol-level prepared statements, server pool sizing, and client wait-time guardrails.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `2a43280208271c554340bb5fbca16e9ecb6194e4f1db05162157322a487edaa2` |
| State   | `sha256-c6149dbd1550e9dbbe51aa97bf697c86d5054e89a74a6aa8fff50c75b42f44e1` |
| Bundle  | `sha256-18cb32c3744736b063c9f9e5e797c7a85b11b09d45d31b9499b7aa84fd2cb36b` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `transaction-pooling-and-prepared-statements` | Practical rules & verification checklist |
| `pool-sizing-and-timeout-budgets` | Practical rules & verification checklist |
| `tls-auth-query-and-zero-downtime-reload` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/pgbouncer-transaction-pooling-pack/build.mjs
node examples/pgbouncer-transaction-pooling-pack/verify.mjs
```
