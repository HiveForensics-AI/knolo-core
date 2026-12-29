# RLS Policy Enforcement and Silent Bypass Hazards

## Hazard

PostgreSQL Row-Level Security (RLS) is frequently misconfigured in ways that silently disable tenant isolation without raising an error. The most common failure is enabling RLS on a table without forcing it on the table owner, or connecting the application as a role with `BYPASSRLS`.

## Checklist

1. **Always pair `ENABLE` with `FORCE`**: `ALTER TABLE orders ENABLE ROW LEVEL SECURITY` does **not** restrict the table owner. Add `ALTER TABLE orders FORCE ROW LEVEL SECURITY` so even the owning role is subject to policies, and run application queries under a dedicated non-owner role (`app_runtime`).
2. **Audit `BYPASSRLS` and `SUPERUSER` roles**: Application connection strings must never use a `SUPERUSER` or `BYPASSRLS` role. Verify with:
   ```sql
   SELECT rolname, rolsuper, rolbypassrls
   FROM pg_roles
   WHERE rolsuper OR rolbypassrls;
   ```
3. **Specify both `USING` and `WITH CHECK`**:
   - `SELECT` and `DELETE` evaluate `USING`.
   - `INSERT` evaluates `WITH CHECK`.
   - `UPDATE` evaluates `USING` on the existing row and `WITH CHECK` on the modified row.
   Always write an explicit `WITH CHECK` predicate on `FOR ALL` and `FOR UPDATE` policies so a tenant cannot execute `UPDATE orders SET tenant_id = '<other-tenant>'` to smuggle rows across tenants.
4. **Understand `PERMISSIVE` vs `RESTRICTIVE`**: Multiple `PERMISSIVE` policies are combined with `OR`. A single accidental `USING (true)` permissive policy overrides every other permissive tenant policy. Use `AS RESTRICTIVE` for mandatory tenant-isolation invariants so they are `AND`-ed with every permissive policy.
5. **Fail-closed default**: When RLS is enabled on a table with no matching policy for a command, PostgreSQL defaults to denying all rows for non-bypass roles. Never add a fallback `USING (true)` policy to silence permission errors during development.
