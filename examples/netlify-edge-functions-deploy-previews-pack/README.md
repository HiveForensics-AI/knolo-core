# Netlify Edge Functions, Atomic Immutable Deploys & Deploy Preview Auth Guards Knowledge Pack

JAMstack and edge-web operations on Netlify covering atomic deploy rollbacks, Netlify-CDN-Cache-Control SWR headers, Edge Function limits, and Deploy Preview access locks.

## Included Skills
- `netlify-cdn-cache-control-and-swr` - Netlify-CDN-Cache-Control Separation, Cache Tags & Instant Atomic Rollbacks
- `netlify-edge-functions-and-background-tasks` - Edge Function 50ms CPU Budgets, Background Functions for Slow Work & Blobs Persistence
- `netlify-deploy-previews-and-env-scoping` - Password/SSO-Protected Deploy Previews, X-Robots-Tag noindex & Scoped Environment Variables

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 511041933adc7a2b604eebef22b85422d4c0f41f02e81e2843127556fbfd7b7d`)
- Verified `stateRoot`: `sha256-f0064368f8092d607c5690ac5fc560677178ea4d91bfe19ee72980e3ec190126`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/netlify-edge-functions-deploy-previews-pack/build.mjs
node examples/netlify-edge-functions-deploy-previews-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
