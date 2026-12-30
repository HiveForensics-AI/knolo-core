---
name: transactional-inserttx-and-unique-opts
description: Enqueue RiverQueue jobs inside domain PostgreSQL transactions via InsertTx with explicit UniqueOpts dedup.
---
# Atomic InsertTx Outbox Pattern & Unique-Job Deduplication

## Operational Guidance
- Always enqueue River (riverqueue) background jobs inside the same pgx transaction as the business state mutation using riverClient.InsertTx(ctx, tx, args, opts) so rolled-back transactions never emit ghost jobs and committed rows never miss jobs.
- Use UniqueOpts (ByArgs, ByPeriod, ByQueue, ByState) on webhook, billing, and email jobs to enforce database-backed idempotency against duplicate user clicks or upstream retries.
