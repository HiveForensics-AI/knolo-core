# OAuth 2.1 PKCE, OIDC Nonce/State Validation & JWKS Rotation Knowledge Pack

Apache-2.0 identity security pack for OAuth 2.1 S256 PKCE enforcement, strict redirect_uri/state/nonce validation, JWT alg/aud pinning, and JWKS key rollover.

## Included Skills
- `oauth2-pkce-redirect-state` - OAuth 2.1 PkceS256Enforcement, Exact redirect_uri & CSRF State
- `oidc-jwt-alg-aud-validation` - OIDC JWT Algorithm Allowlist, iss/aud Verification & Clock Skew Bounds
- `oidc-jwks-rotation-refresh` - JWKS Cache Refresh-on-Unknown-kid, Refresh Token Rotation & Reuse Detection

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0154ce9b30b4a84d37e6e514fe967a130f7584b69c6255afa8d5687b447c3cf2`)
- Verified `stateRoot`: `sha256-7155f0eab7ffdd883b8f1180c96f439ad3677e99245d40b505617b01d7107ad5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/oauth2-oidc-pkce-jwks-pack/build.mjs
node examples/oauth2-oidc-pkce-jwks-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
