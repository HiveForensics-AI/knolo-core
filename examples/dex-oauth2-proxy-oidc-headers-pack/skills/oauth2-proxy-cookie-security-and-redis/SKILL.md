---
name: oauth2-proxy-cookie-security-and-redis
description: Stop HTTP 400 Request Header Too Large errors and session hijacking in OAuth2-Proxy by switching to Redis sessions and enforcing Secure/HttpOnly cookies.
---
# OAuth2-Proxy Session & Cookie Security

## Session Standards
- Use `--session-store-type=redis` (with Redis password/TLS) in `oauth2-proxy` whenever IdP groups/tokens push encrypted cookies above `4 KB`—chunked browser cookies trigger `400 Bad Request / Request Header Too Large` in NGINX/ALB and leak excessive cookie overhead on every static asset request.
- Generate a cryptographically random 32-byte base64 `--cookie-secret` (stored in KMS/Vault), keep `--cookie-secure=true`, `--cookie-httponly=true`, `--cookie-samesite=lax`, and set `--cookie-refresh` shorter than access-token expiry so revoked users lose access promptly.
- Always restrict `--email-domain` or `--allowed-group` explicitly—never leave `--email-domain=*` on internal tools!
