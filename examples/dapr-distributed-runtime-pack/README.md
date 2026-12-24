# Dapr Sidecar Resiliency, State Concurrency & PubSub Scoping Knowledge Pack

Cloud-native microservice building blocks for Dapr mTLS access control, declarative resiliency policies, and optimistic ETag state concurrency.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `65058509653e3a72294aaab9b2384e389ffceeb5809703a2ae9cc16461ddaea2` |
| State   | `sha256-f45baf037963ecaa13fc86b0878033da9fe1a21786fab1c966f21e1c50a9fac8` |
| Bundle  | `sha256-e44db4d0a1af0870551a6b3dd19c6fde2ea98165c581d776444bc6a5f220ccbb` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `dapr-resiliency-timeouts-breakers` | Practical rules & verification checklist |
| `dapr-state-etag-outbox` | Practical rules & verification checklist |
| `dapr-mtls-acl-pubsub-scoping` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/dapr-distributed-runtime-pack/build.mjs
node examples/dapr-distributed-runtime-pack/verify.mjs
```
