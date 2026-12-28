---
name: smart-tags-and-index-enforcement
description: Control exposed GraphQL schemas with dedicated API schemas, @omit smart comments, and indexed foreign keys.
---
# Schema Exposure Smart Tags, Omit Sensitive Columns & FK Indexes

## Minimal Public Surface
- Keep internal tables in a `app_private` schema (never exposed to PostGraphile) and expose only vetted views, functions, and `app_public` tables with explicit `@omit` smart tags on sensitive or write-only columns.
- Index every foreign key and `RLS` predicate column (`tenant_id`, `owner_id`) so GraphQL nested relation joins never devolve into sequential scans.
