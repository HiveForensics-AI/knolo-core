---
name: drizzle-prepared-statements-and-sql-safety
description: Prevent SQL injection and cut query-building overhead in Drizzle ORM using sql.placeholder(), parameterized sql templates, and narrow column selects.
---
# Prepared Statements & Parameterization Safety

## Query Standards
- Never pass untrusted user strings into `sql.raw()`—always use the tagged ``sql`... ${userInput}` `` template or Drizzle query builders (`eq`, `inArray`, `and`) so values bind as safe query parameters.
- Pre-compile hot-path lookups with `.prepare('get_user_by_id')` and `sql.placeholder('id')` (note: disable named prepared statements `prepare: false` on `postgres.js` when connecting through PgBouncer transaction pooling).
- Select only required columns (`db.select({ id: users.id, email: users.email })`) rather than wide `select()` across tables with large `jsonb` or text columns.
