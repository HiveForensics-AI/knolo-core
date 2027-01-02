---
name: supabase-service-role-and-supavisor-pool
description: Prevent total RLS bypasses and connection exhaustion in Supabase by keeping service_role server-only and routing serverless apps through Supavisor transaction mode.
---
# Key Containment & Supavisor Connection Pooling

## Security & Pooling
- Never bundle `SUPABASE_SERVICE_ROLE_KEY` into frontend code, mobile apps, or `NEXT_PUBLIC_*` env vars—it bypasses all RLS policies completely; reserve it strictly for verified server-side jobs and Edge Functions.
- Connect serverless functions and Node/Python backends through **Supavisor Transaction Mode** (port `6543`) with driver prepared statements disabled (`prepare: false` / `pgbouncer=true`), reserving direct/session port `5432` strictly for schema migrations.
- Never trust `user_metadata` inside RLS policies (users can edit their own `user_metadata`); read authorization roles exclusively from `app_metadata` or server-managed membership tables.
