---
name: cloudflare-access-jwt-backend-verification
description: Prevent origin bypasses behind Cloudflare Access by cryptographically verifying Cf-Access-Jwt-Assertion against team JWKS and AUD tags inside backend apps.
---
# Backend JWT Verification & Service Tokens

## Defense in Depth
- Never trust `Cf-Access-Authenticated-User-Email` headers blindly without verifying the signed `Cf-Access-Jwt-Assertion` JWT against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs` and checking exact `aud` (Application Audience Tag) and `exp`.
- Use Cloudflare Access **Service Tokens** (`CF-Access-Client-Id` / `CF-Access-Client-Secret`) with short rotation cycles for CI/webhook machine clients instead of whitelisting broad cloud IP ranges via Bypass rules.
- Require MFA / IdP group membership in Access policies and keep session durations short (`8–24h`) for admin panels.
