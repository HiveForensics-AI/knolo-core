---
name: nginx-auth-request-and-cookie-domain-scoping
description: Wire NGINX auth_request to Vouch Proxy /validate with strict cookie domain, Secure, and SameSite attributes.
---
# NGINX auth_request Wiring & Strict Cookie Domain Hygiene

## Operational Guidance
- Configure NGINX auth_request /validate with error_page 401 = @error401 redirecting to https://vouch.example.com/login?url=..., and scope vouch.cookie.domain strictly to the shared parent domain with secure: true and httpOnly: true.
- Set proxy_pass_request_body off and proxy_set_header Content-Length '' on the /validate subrequest so large POST/PUT file uploads are never buffered during auth validation.
