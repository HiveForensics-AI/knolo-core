# GitHub Apps Installation Tokens, Webhook HMAC-SHA256 & Secondary Rate Limits Knowledge Pack

GitHub platform integration standards for GitHub Apps short-lived installation tokens, X-Hub-Signature-256 webhook verification, and primary/secondary rate-limit backoff.

## Included Skills
- `github-apps-installation-tokens-and-jwt` - RS256 App JWTs, Scoped 1-Hour Installation Tokens & Minimal Repository Permissions
- `github-apps-webhook-hmac-and-dedup` - X-Hub-Signature-256 Raw-Body Verification, X-GitHub-Delivery Idempotency & Async Ack
- `github-apps-rate-limits-and-conditional-etags` - Primary & Secondary Rate-Limit Backoff, Retry-After Respect & ETag Conditional Requests

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6d7d272490cbf4f654fe5910098ac4685a3098e2cd0fceb73fb2d77be16c3564`)
- Verified `stateRoot`: `sha256-7e234f19f93b21e66c7971ff005d8b483e89507c9de52e901bd1ceb5572acd2f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/github-apps-webhook-installation-token-pack/build.mjs
node examples/github-apps-webhook-installation-token-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
