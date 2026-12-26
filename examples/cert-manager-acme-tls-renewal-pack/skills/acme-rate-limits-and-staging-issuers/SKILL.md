# Preventing Let's Encrypt ACME Rate-Limit Lockouts

## Enforcing AcmeRateLimitGuard
Let's Encrypt enforces strict production rate limits (duplicate certificates per week, failed validations per hour). A broken Ingress or DNS permission loop can lock a domain out of production issuance for 7 days.
- Always validate new `ClusterIssuer` / `Ingress` / `Gateway` manifests against the Let's Encrypt **Staging** ACME directory (`https://acme-staging-v02.api.letsencrypt.org/directory`) before switching to production (`AcmeRateLimitGuard`).
- Set `privateKey.rotationPolicy: Always` on `Certificate` specs for forward secrecy, and pin explicit `algorithm: ECDSA` (`size: 256`) for smaller TLS handshakes and faster verification.
- Monitor `certmanager_certificate_ready_status` and `certmanager_certificate_expiration_timestamp_seconds`; alert when any certificate has fewer than 21 days remaining (well ahead of the default 30-day renewal window).\n