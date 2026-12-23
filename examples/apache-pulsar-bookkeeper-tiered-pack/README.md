# Apache Pulsar BookKeeper Quorum, Subscriptions & Deduplication Pack

An original Apache-2.0 Knowledge Pack for messaging engineers tuning Pulsar BookKeeper E/Qw/Qa durability ensembles, Key_Shared ordering, dead-letter policies, and broker message deduplication.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `d646fce5abde19a5c313877bef24fc92b9b2c034caaa4becc2dd8adfa6b041b4` |
| State   | `sha256-5f26ab1e9c123e1c5dadda8e3c3a969fb00b86b263633369a973a37f86e320b4` |
| Bundle  | `sha256-46ec1a70391160abe23d19964e804cabf7d36427a8048e1499f95b4a3c4ca2e6` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `bookkeeper-quorum-durability` | Practical rules & verification checklist |
| `subscriptions-key-shared-and-dlq` | Practical rules & verification checklist |
| `message-deduplication-and-schema-registry` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/apache-pulsar-bookkeeper-tiered-pack/build.mjs
node examples/apache-pulsar-bookkeeper-tiered-pack/verify.mjs
```
