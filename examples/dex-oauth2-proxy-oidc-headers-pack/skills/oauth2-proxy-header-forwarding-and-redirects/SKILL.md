---
name: oauth2-proxy-header-forwarding-and-redirects
description: Prevent open-redirect phishing and header spoofing in OAuth2-Proxy with exact --whitelist-domain entries and strict NGINX auth_request_set mappings.
---
# Redirect Safety & Header Hygiene

## Security Boundaries
- Restrict `--whitelist-domain` strictly to your exact trusted internal hostnames (never `*` or broad suffixes), preventing attackers from abusing `/oauth2/start?rd=...` as an open redirector.
- Keep `--pass-access-token=false` and `--pass-authorization-header=false` unless the upstream app genuinely requires the raw IdP bearer token, avoiding accidental token leakage into upstream app logs.
- When using NGINX `auth_request` mode, explicitly map `auth_request_set $user $upstream_http_x_auth_request_user; proxy_set_header X-Forwarded-User $user;` so client-forged headers are always overwritten.
