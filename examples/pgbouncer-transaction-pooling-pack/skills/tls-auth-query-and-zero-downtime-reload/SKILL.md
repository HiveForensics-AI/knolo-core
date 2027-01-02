# SCRAM-SHA-256 Auth, TLS & Zero-Downtime Upgrades

## Hardening Client-to-Pooler Transport
- Use `auth_type = scram-sha-256` with `auth_query` executed by a least-privilege `pgbouncer_auth` role calling a `SECURITY DEFINER` lookup function rather than storing static plaintext passwords in `userlist.txt`.
- Enforce `client_tls_sslmode = require` (or `verify-full` with mTLS) and `server_tls_sslmode = verify-full` when PgBouncer runs on a separate host from PostgreSQL.
- Use `PAUSE <db>;` / `RELOAD;` / `RESUME <db>;` or online binary restart (`-R` on Unix sockets with `so_reuseport = 1`) for config and binary updates without dropping active transactions.\n