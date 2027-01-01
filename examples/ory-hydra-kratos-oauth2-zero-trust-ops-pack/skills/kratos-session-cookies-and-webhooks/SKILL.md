---
name: kratos-session-cookies-and-webhooks
description: Protect authentication flows from CSRF and webhook latency cascades.
---
# Kratos Session Cookie Security & Async Identity Webhooks

## Operational Guidance
- Configure Ory Kratos session cookies with SameSite=Lax, HttpOnly, and Secure on a tight domain boundary, paired with dedicated secrets.cookie rotation arrays.
- Mark non-blocking Kratos after-registration hooks as async (response.ignore=true) so downstream CRM outages never block user sign-ups.
