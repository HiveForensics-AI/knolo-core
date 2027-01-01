# Mastodon ActivityPub Instance Operations, Sidekiq Queues, Media Pruning & PostgreSQL Pack

Original Apache-2.0 engineering runbook covering Mastodon Sidekiq queue isolation, tootctl media/preview pruning, PgBouncer pooling, and ActivityPub federation resilience.

## Included Skills
- `sidekiq-queue-isolation-and-retries` - Sidekiq Queue Separation (push/pull/ingress/default)
- `tootctl-media-pruning-and-object-storage` - tootctl Media Cache Pruning & S3/R2 Object Storage
- `streaming-api-and-postgres-autovacuum` - Node Streaming Service & PostgreSQL Autovacuum Tuning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ed17dec0b49d85cebb57247320c6c6147b872cab205e50e0e8bc1b3e2bba21a3`)
- Verified `stateRoot`: `sha256-2f2d16065d52c8db0fbb074b96dd267e87161e41594d22ffda8bf8ea882752af`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/mastodon-federation-sidekiq-media-cache-ops-pack/build.mjs
node examples/mastodon-federation-sidekiq-media-cache-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
