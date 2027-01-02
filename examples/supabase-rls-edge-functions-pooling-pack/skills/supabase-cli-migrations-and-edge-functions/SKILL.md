---
name: supabase-cli-migrations-and-edge-functions
description: Manage Supabase schema changes and Edge Functions reliably via supabase db push in CI, Security Advisor audits, and JWT verification.
---
# Migrations & Edge Functions Hygiene

## Operations
- Author all schema, RLS, and RPC changes as SQL files under `supabase/migrations/` and promote them via `supabase db push` in CI rather than editing production tables manually in the Studio dashboard.
- Run Supabase Database Linter (`supabase db lint`) in CI to catch missing RLS, overly permissive policies, and `SECURITY DEFINER` functions missing `SET search_path = ''`.
- Verify caller JWTs inside Supabase Edge Functions (`supabase.auth.getUser(token)`) before executing privileged `service_role` mutations.
