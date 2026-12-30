# listmonk Go High-Throughput Newsletter Engine, SMTP Rate Limiting, Bounce Webhooks & Postgres Ops Knowledge Pack

Original Apache-2.0 engineering runbook covering listmonk multi-SMTP connection pools, SES/Postmark bounce webhooks, double opt-in compliance, and PostgreSQL indexing.

## Included Skills
- `smtp-pool-throttling-and-ip-warmup` - SMTP Pool Rate Throttling & Sender-Reputation Protection
- `bounce-webhooks-and-blocklisting` - Automated Hard-Bounce Processing & Suppression Hygiene
- `postgres-vacuum-and-public-endpoint-split` - Public vs Admin Route Separation & PostgreSQL List Scaling

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b30871c84dcefcf6cc1387272b6043a4316a4083da381fbcad13aae40ebe5e73`)
- Verified `stateRoot`: `sha256-412a6972c5643c875f9b7b05d2a21f19d294a35e1be378579f6e7b0b687402f5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/listmonk-high-throughput-newsletter-smtp-pack/build.mjs
node examples/listmonk-high-throughput-newsletter-smtp-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
