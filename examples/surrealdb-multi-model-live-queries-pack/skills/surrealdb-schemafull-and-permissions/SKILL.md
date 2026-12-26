---
name: surrealdb-schemafull-and-permissions
description: Enforce strict data integrity and multi-tenant isolation in SurrealDB using SCHEMAFULL definitions, typed record<T> fields, and explicit table PERMISSIONS.
---
# SurrealDB SCHEMAFULL & Row-Level Authorization

## Schema & Security Invariants
- Declare production tables as `DEFINE TABLE orders SCHEMAFULL` with explicit `DEFINE FIELD ... TYPE` constraints (e.g. `record<user>`, `datetime`, `decimal`) so malformed payloads fail at write time rather than corrupting downstream queries in `surrealdb`.
- Always define explicit `PERMISSIONS FOR select, create, update, delete WHERE owner = $auth.id` on client-accessible tables; never leave tables at `PERMISSIONS FULL` when using direct client/WebSocket authentication.
- Keep `DEFINE ACCESS ... TYPE RECORD` JWT secrets rotated and validate `$auth` presence explicitly in custom `DEFINE FUNCTION` helpers.
