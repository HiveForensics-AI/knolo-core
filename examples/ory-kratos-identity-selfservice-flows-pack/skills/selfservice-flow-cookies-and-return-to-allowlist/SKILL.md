---
name: selfservice-flow-cookies-and-return-to-allowlist
description: Bind Kratos public URLs, cookie domains, and return_to allowlists to prevent CSRF mismatches and open redirects.
---
# Self-Service Flow Cookies, CSRF Alignment & Open-Redirect Defense

## Operational Guidance
- Serve Kratos Public API and the login/registration UI on the same eTLD+1 domain with SameSite=Lax and Secure cookies, ensuring CSRF flow cookies survive browser redirects without falling back to insecure relaxations.
- Configure selfservice.allowed_return_urls strictly to trusted origins and keep the Kratos Admin API (port 4434) isolated on an internal network unreachable from the public ingress.
