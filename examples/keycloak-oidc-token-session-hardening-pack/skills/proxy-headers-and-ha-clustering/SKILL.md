# Reverse Proxy Headers, Hostname v2 & Infinispan HA

## Production Deployment Hygiene
- Configure `KC_HOSTNAME` explicitly and set `KC_PROXY_HEADERS=xforwarded` (only behind a trusted edge proxy that strips client-supplied `X-Forwarded-*` headers) so OIDC discovery issuer URLs and Secure/HttpOnly session cookies never break or get spoofed.
- Run at least 2 Keycloak pods with Infinispan distributed caches (`JDBC_PING` or `DNS_PING`), external PostgreSQL with connection pooling, and pinned realm-export automation for reproducible staging-to-prod promotion.\n