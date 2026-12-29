# RLS Query Planning, InitPlan Caching, and Indexing

## Hazard

Naive RLS policies can silently degrade indexed point lookups into full sequential scans across every tenant's rows, causing severe latency spikes and CPU exhaustion in multi-tenant production databases.

## Checklist

1. **Wrap `current_setting()` in a scalar subselect (`InitPlan`)**: Calling `current_setting('app.tenant_id', true)` directly in a policy expression can force per-row evaluation in complex plans. Wrap it in a scalar subselect so the planner evaluates it once per statement as an `InitPlan`:
   ```sql
   CREATE POLICY invoices_tenant_isolation ON invoices
     AS RESTRICTIVE
     FOR ALL
     TO app_runtime
     USING (
       tenant_id = (SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid)
     )
     WITH CHECK (
       tenant_id = (SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid)
     );
   ```
2. **Lead composite B-tree indexes with `tenant_id`**: Define indexes as `(tenant_id, created_at DESC)` or `(tenant_id, status, id)` rather than `(created_at DESC)`. Putting `tenant_id` first lets PostgreSQL satisfy the RLS predicate as an `Index Cond` instead of scanning across tenants and discarding rows with a `Filter`.
3. **Avoid non-leakproof predicates in policies**: PostgreSQL will not push user-supplied non-leakproof functions ahead of an RLS filter. Keep policy predicates limited to simple equality or membership checks on indexed columns using built-in `LEAKPROOF` operators (`=`, `IN`).
4. **Avoid correlated subqueries in hot-path policies when possible**: If a policy checks membership via `EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = t.tenant_id AND m.user_id = ...)`, ensure `memberships` has a unique covering index on `(user_id, tenant_id)` and verify the plan with `EXPLAIN (ANALYZE, BUFFERS)`.
5. **Verify plans as the runtime role**: Always run `EXPLAIN (ANALYZE, BUFFERS)` after `SET ROLE app_runtime` and `SET LOCAL app.tenant_id = '...'`. Running `EXPLAIN` as a superuser omits RLS predicates from the plan completely.
