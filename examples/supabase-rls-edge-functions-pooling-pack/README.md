# Supabase Row-Level Security Performance, Supavisor Pooling & Service-Role Isolation Knowledge Pack

Production Supabase engineering for index-backed RLS policies, strict service_role key containment, Supavisor transaction pooling, and CLI migration workflows.

## Included Skills
- `supabase-rls-indexing-and-initplan` - Mandatory RLS on public Tables, (select auth.uid()) InitPlan Caching & Policy Indexes
- `supabase-service-role-and-supavisor-pool` - Never Exposing service_role to Clients, Supavisor Port 6543 & Prepared Statement Rules
- `supabase-cli-migrations-and-edge-functions` - Git-Tracked supabase/migrations, Database Linter Checks & Edge Function Auth

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 78dde2e3b48df6460ea2503832528be26159491da146bad01b0def1ae61a27fd`)
- Verified `stateRoot`: `sha256-a0f201a31d42eeac3c8b816faf7a25e24711d16157d95d42714292894152d1a4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/supabase-rls-edge-functions-pooling-pack/build.mjs
node examples/supabase-rls-edge-functions-pooling-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
