# Views, SECURITY DEFINER Functions, and Privilege Escalation

## Hazard

Even when base tables enforce `FORCE ROW LEVEL SECURITY`, views, materialized views, and `SECURITY DEFINER` functions can silently execute with the owner's privileges and bypass the caller's RLS policies.

## Checklist

1. **Set `security_invoker = true` on PostgreSQL 15+ views**: By default, views check permissions and RLS policies as the **view owner**, not the querying role. If a superuser or migration role owns the view, every tenant sees all rows. Create views with both `security_invoker` and `security_barrier`:
   ```sql
   CREATE VIEW tenant_invoice_totals
   WITH (security_invoker = true, security_barrier = true) AS
   SELECT tenant_id, count(*) AS invoice_count, sum(total_cents) AS total_cents
   FROM invoices
   GROUP BY tenant_id;
   ```
2. **Use `security_barrier = true` against side-channel leaks**: Without `security_barrier`, a caller-supplied non-leakproof function (for example, a function that raises an error on a secret column value) may be evaluated by the planner before the view's filter predicate.
3. **Lock down `SECURITY DEFINER` functions**:
   - Prefer `SECURITY INVOKER` (the default) unless privilege elevation is strictly required.
   - When `SECURITY DEFINER` is unavoidable, pin `SET search_path = pg_catalog, pg_temp`, `REVOKE ALL ON FUNCTION ... FROM PUBLIC`, grant execute only to the specific runtime role, and enforce `tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid` explicitly inside the function body.
4. **Never expose multi-tenant materialized views directly**: PostgreSQL does not support RLS on materialized views, and `REFRESH MATERIALIZED VIEW` runs as the owner. Gate access behind a `security_invoker` view or a regular tenant-scoped rollup table with `FORCE ROW LEVEL SECURITY`.
5. **Audit triggers and cross-table references**: `AFTER` triggers and foreign-key referential checks execute as the table owner. Do not return raw constraint error details containing foreign key values directly to API callers.
