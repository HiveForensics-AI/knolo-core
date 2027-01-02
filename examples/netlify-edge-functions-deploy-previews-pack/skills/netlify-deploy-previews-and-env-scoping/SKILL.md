---
name: netlify-deploy-previews-and-env-scoping
description: Prevent Google indexing and production secret leaks on Netlify Deploy Previews with scoped env vars, noindex headers, and auth protection.
---
# Preview Security & Env Isolation

## Environment Hygiene
- Scope production secrets (`STRIPE_LIVE_KEY`, `DATABASE_URL_PROD`) strictly to the **Production** deploy context in Netlify Environment Variables (never `All scopes`), giving **Deploy Previews** and **Branch Deploys** isolated staging/test credentials.
- Inject `X-Robots-Tag: noindex, nofollow` headers on non-production contexts and enable Site/Preview Authentication (Password/SSO) on private internal apps so PR preview URLs never leak unreleased features to search engines.
- Turn off untrusted public fork Deploy Previews or require maintainer approval before building external PRs.
