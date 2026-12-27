---
name: supabase-rls-indexing-and-initplan
description: Secure Supabase tables without tanking query latency by enabling RLS on every public table, indexing policy columns, and wrapping auth.uid() in a scalar subselect.
---
# Supabase RLS Security & Performance Rules

## Authorization & Speed
- Enable `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` on **every** table in the `public` schema exposed via PostgREST (`supabase` exposes any public table without RLS to anyone holding the public `anon` key!).
- Wrap `auth.uid()` and `auth.jwt()` inside `(select auth.uid())` inside RLS `USING`/`WITH CHECK` policies so PostgreSQL evaluates it once per statement as an `InitPlan` rather than once per row.
- Always create B-tree indexes on columns referenced by RLS policies (`user_id`, `org_id`) and explicitly specify `TO authenticated` so anon queries skip policy evaluation entirely.
