# Caddy ACME Automatic TLS & Distributed Storage

## Operational Rules
- Share a single lock-capable storage backend (Consul, Redis, or S3 with distributed locks) across every Caddy replica so instances coordinate certificate issuance instead of hitting ACME rate limits.
- Configure `on_demand_tls` strictly with an `ask` validation endpoint that verifies domain ownership and enforces per-tenant quotas; never leave on-demand issuance open to arbitrary SNI hostnames.
- Pin explicit ACME staging CA URLs in non-production environments to preserve Let's Encrypt production certificate quotas during load tests.
- Monitor certificate expiry metrics 30 days ahead of renewal windows and alert when any domain fails two consecutive renewal attempts.

## Verification Checklist
- Confirm `caddy_tls_certificate_expiration_timestamp_seconds` reports >25 days remaining on all production hostnames.
- Verify distributed storage lock acquisition succeeds without duplicate ACME orders across replicas.\n