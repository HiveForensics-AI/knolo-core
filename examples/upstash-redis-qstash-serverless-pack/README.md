# Upstash Serverless Redis REST, Sliding-Window Ratelimit & QStash Verification Knowledge Pack

Original Apache-2.0 engineering runbook covering Upstash Redis HTTP pipelining, multi-region read-your-writes consistency, `@upstash/ratelimit` ephemeral caches, and QStash signature checks.

## Included Skills
- `upstash-rest-pipelining-and-commands` - Upstash REST Pipelining, Command Budgeting & Multi-Region Reads
- `qstash-signature-and-dlq-retries` - QStash JWT Signature Verification, Deduplication & DLQ Recovery
- `edge-ratelimit-ephemeral-cache` - Serverless Rate Limiting, Ephemeral Caches & Fail-Open Policy

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e83e199ad1fcb3fc399893d9e8062040e7c71174f32a8ec5cff4f33461cd6412`)
- Verified `stateRoot`: `sha256-d110fd83c753b1be92fc5a54ca7ba1641c02469c2cc3329050c03207e8c2b8da`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/upstash-redis-qstash-serverless-pack/build.mjs
node examples/upstash-redis-qstash-serverless-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
