---
name: github-apps-installation-tokens-and-jwt
description: Replace fragile Personal Access Tokens with GitHub Apps using 10-minute RS256 JWTs, cached 1-hour installation tokens, and narrow repository scopes.
---
# GitHub Apps Authentication & Least Privilege

## Token Lifecycle
- Replace user Personal Access Tokens (PATs) with **GitHub Apps** (`github-apps`): sign a short-lived RS256 App JWT (`iat = now - 60s` for clock drift, `exp = now + 9m`), exchange it for a 1-hour installation access token scoped to exact `repositories` and minimal `permissions`, and cache the token in memory until ~5 minutes before expiry.
- Request only the narrowest required permissions (e.g. `pull_requests: write`, `checks: write`, `contents: read`)—avoid requesting `administration: write` or `contents: write` unless strictly needed.
- Store the App private `.pem` key in KMS/Secrets Manager and rotate it periodically without downtime (GitHub Apps support multiple active private keys).
