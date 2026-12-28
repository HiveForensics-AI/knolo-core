---
name: authelia-authentik-forward-auth-header-trust
description: Prevent trivial authentication spoofing behind Authelia or Authentik ForwardAuth by stripping client-supplied Remote-User headers and blocking direct backend access.
---
# Forward-Auth Header Trust Boundaries

## Critical Security Rules
- Whenever protecting internal apps via `authelia` or Authentik **ForwardAuth** (NGINX `auth_request`, Traefik `forwardAuth`, Caddy `forward_auth`), ensure the reverse proxy **overwrites/strips** any client-supplied `Remote-User`, `Remote-Groups`, `Remote-Email`, and `X-Authentik-*` headers before proxying upstream.
- Lock down protected backend applications on a private loopback/container network reachable **exclusively** by the authenticating reverse proxy—if any user can reach the backend port directly, ForwardAuth is completely bypassed.
- Prefer native **OIDC / SAML** integration over ForwardAuth whenever the target app supports it (eliminating header-trust coupling and enabling clean per-app scopes).
