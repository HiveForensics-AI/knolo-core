# OAuth2-Proxy & Dex OIDC Cookie Encryption, Upstream Header Stripping & Group Mapping Knowledge Pack

Kubernetes and reverse-proxy OIDC authentication patterns for OAuth2-Proxy encrypted cookies/Redis sessions, Dex connector isolation, and safe upstream header forwarding.

## Included Skills
- `oauth2-proxy-cookie-security-and-redis` - 32-Byte Cookie Secrets, Redis Session Store for Large Group JWTs & SameSite/Secure Flags
- `oauth2-proxy-header-forwarding-and-redirects` - Safe --set-xauthrequest Headers, Strict --whitelist-domain & Avoiding Open Redirects
- `dex-oidc-connectors-and-ha-storage` - Dex PostgreSQL/Kubernetes Storage, Exact staticClients & Connector Group Filtering

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 502f220cd0e45cb9a374a45e8a1089b53f0a57da4472127780e33a4c6045c0f3`)
- Verified `stateRoot`: `sha256-89c2d43e5b97283ea5e027e4a3a30849a09f134b75b51188a6e634a8e0bc7850`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dex-oauth2-proxy-oidc-headers-pack/build.mjs
node examples/dex-oauth2-proxy-oidc-headers-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
