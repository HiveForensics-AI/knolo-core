# CockroachDB Serializable Transactions & Contention Pack

An original Apache-2.0 Knowledge Pack for database and backend agents preventing SQLSTATE 40001 serialization retries, write-intent contention, and range hotspots in CockroachDB.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `650c61a73b441822bb2a25281af7e66d4f2341e71689a865cd2ffe3cb78f3ee2` |
| State   | `sha256-c1b58501eeba0d0ebb03e087164a9da008d66e2c54b6540a3415d7d35aafca26` |
| Bundle  | `sha256-e77d41b8886f03140ec742683177ed3ad26818dfb6a6dd087d5c838f777d857c` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `serializable-retry-loop-discipline` | Practical rules & verification checklist |
| `contention-hotspots-and-primary-keys` | Practical rules & verification checklist |
| `follower-reads-and-online-schema-changes` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/cockroachdb-serializable-txn-pack/build.mjs
node examples/cockroachdb-serializable-txn-pack/verify.mjs
```
