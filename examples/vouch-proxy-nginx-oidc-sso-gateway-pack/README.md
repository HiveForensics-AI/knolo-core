# Vouch Proxy NGINX auth_request OIDC/OAuth2 SSO, Cookie Domain Scoping & JWT Claims Forwarding Pack

Original Apache-2.0 engineering runbook covering Vouch Proxy NGINX auth_request wiring, signed/compressed session cookies, IdP group allowlists, and fail-closed error redirects.

## Included Skills
- `nginx-auth-request-and-cookie-domain-scoping` - NGINX auth_request Wiring & Strict Cookie Domain Hygiene
- `header-stripping-and-group-allowlists` - Anti-Spoofing Header Hygiene & OIDC Group Allowlists
- `jwt-secret-rotation-and-cookie-size-caps` - Cookie Size Limits, Claim Filtering & Secret Management

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8934281d69e2bb2bcdb8e4ece8464e219f76b07ec556deea87a34e836779a6ff`)
- Verified `stateRoot`: `sha256-41a5390d4e8fc0840c0fa7abaf83ff65e342f53b805603f39c02f3c16775b67c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vouch-proxy-nginx-oidc-sso-gateway-pack/build.mjs
node examples/vouch-proxy-nginx-oidc-sso-gateway-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
