# Multi-Tenant Schema Design and Migration Safety

## Hazard

Schema migrations frequently introduce new tables, foreign keys, or unique constraints that forget tenant scoping, silently breaking multi-tenant isolation or leaking cross-tenant metadata through constraint errors.

## Checklist

1. **Use composite foreign keys including `tenant_id`**: A single-column foreign key `REFERENCES projects(id)` allows tenant A to insert a task pointing to tenant B's project UUID if tenant A guesses or obtains the ID. Add `UNIQUE (tenant_id, id)` on parent tables and reference `FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id)`.
2. **Scope unique constraints by `tenant_id`**: Prefer `UNIQUE (tenant_id, slug)` over `UNIQUE (slug)` so duplicate-key violations cannot be used as an oracle to enumerate another tenant's slugs, workspace names, or email addresses.
3. **Enforce an automated CI catalog gate**: Run a migration check that fails CI if any table in the `public` (or application) schema lacks `ENABLE` + `FORCE` RLS or has zero policies:
   ```sql
   SELECT n.nspname AS schema_name, c.relname AS table_name,
          c.relrowsecurity, c.relforcerowsecurity,
          count(p.policyname) AS policy_count
   FROM pg_class c
   JOIN pg_namespace n ON n.oid = c.relnamespace
   LEFT JOIN pg_policies p
     ON p.schemaname = n.nspname AND p.tablename = c.relname
   WHERE c.relkind = 'r'
     AND n.nspname = 'public'
   GROUP BY 1, 2, 3, 4
   HAVING NOT c.relrowsecurity
       OR NOT c.relforcerowsecurity
       OR count(p.policyname) = 0;
   ```
4. **Block `NO FORCE ROW LEVEL SECURITY` and `DISABLE ROW LEVEL SECURITY` in migration lint**: Any migration containing `DISABLE ROW LEVEL SECURITY`, `NO FORCE ROW LEVEL SECURITY`, or `USING (true)` must require explicit security review.
5. **Test cross-tenant isolation with two non-superuser fixtures**: Every migration test suite should seed two tenants (`tenant_a`, `tenant_b`), switch to `app_runtime`, and assert that `SELECT`, `INSERT`, `UPDATE`, and `DELETE` across tenant boundaries return 0 rows or fail with `42501` (`insufficient_privilege`).
