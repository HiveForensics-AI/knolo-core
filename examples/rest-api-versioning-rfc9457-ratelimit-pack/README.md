# REST API Versioning, RFC 9457 Problem Details & Rate-Limit Governance Knowledge Pack

Original Apache-2.0 engineering runbook covering backwards-compatible API evolution, RFC 9457 structured errors, cursor pagination, and token-bucket rate limiting.

## Included Skills
- `rfc9457-problem-details-errors` - RFC 9457 Problem Details & Safe Error Contracts
- `cursor-pagination-and-idempotent-writes` - Keyset Cursor Pagination, ETags & Conditional Updates
- `rate-limiting-and-deprecation-headers` - Token-Bucket Rate Limiting, Retry-After & Sunset Deprecation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7b16d2e22dc99488ebe20dd0b42e88fd59648f8fa138d5c0c1231659ca5c50a1`)
- Verified `stateRoot`: `sha256-17d05aa524de999131a0cff79993b8fd1bad58292fe5263255b4c7bd876e10c6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rest-api-versioning-rfc9457-ratelimit-pack/build.mjs
node examples/rest-api-versioning-rfc9457-ratelimit-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
