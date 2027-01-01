# OAuth 2.1, OIDC PKCE, DPoP Sender-Constrained Tokens & JWKS Caching Pack

Original Apache-2.0 engineering runbook covering OAuth 2.1 PKCE S256, exact redirect_uri matching, refresh-token reuse detection, and JWKS kid-miss refresh throttling.

## Included Skills
- `pkce-exact-redirect-and-refresh-rotation` - Mandatory S256 PKCE, Exact redirect_uri & Refresh Token Reuse Detection
- `jwks-validation-and-audience-pinning` - Strict iss/aud/alg JWT Verification & Rate-Limited JWKS Refresh

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c065e74ac9095576b473d92e7d853807d965eb8c250959c45832af09527ef383`)
- Verified `stateRoot`: `sha256-cc4b2d1b939b3a9b52f092c3f35709b51f8928c97337184c4c805d35bb6334ec`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/oauth2-oidc-pkce-dpop-token-security-ops-pack/build.mjs
node examples/oauth2-oidc-pkce-dpop-token-security-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
