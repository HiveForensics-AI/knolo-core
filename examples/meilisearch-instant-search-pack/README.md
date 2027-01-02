# Meilisearch Index Settings, Ranking Rules & Tenant Token Security Knowledge Pack

Focused operational patterns for Meilisearch LMDB sizing, searchable/filterable attribute pruning, and multi-tenant JWT search token scoping.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `ce43d11ac5bb76681e86bd8f4d74e56eb786ff91ea580b00362635361ce7a2e1` |
| State   | `sha256-c92de232f5207bfa3761c3c39e193b9ebd2c98624991f037e5f3d34751ec7eb6` |
| Bundle  | `sha256-c7a2d7423648b9eb69e865b3d86e254549462e9589910c76e6fb378d92e83103` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `meilisearch-index-settings-ranking` | Practical rules & verification checklist |
| `meilisearch-tenant-tokens-security` | Practical rules & verification checklist |
| `meilisearch-lmdb-snapshots-upgrades` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/meilisearch-instant-search-pack/build.mjs
node examples/meilisearch-instant-search-pack/verify.mjs
```
