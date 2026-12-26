# Debezium WAL Slot Safety, Incremental Snapshots & Outbox CDC Knowledge Pack

Change-data-capture production rules for Debezium PostgreSQL/MySQL replication slots, watermarked incremental snapshots, and schema-safe outbox routing.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `11c560acbfc753dd603dcb716f245260d2f8d204c124851c77c48f63eed212b9` |
| State   | `sha256-9904b2a5ddbd1049a856b157f403006919067955412834dae9a2cdd94e55e45a` |
| Bundle  | `sha256-a4acb6789e718da0721c446196b96fd44c4c5b37a7d20daa479c833143a44ade` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `debezium-replication-slot-wal-safety` | Practical rules & verification checklist |
| `debezium-incremental-snapshots-watermarks` | Practical rules & verification checklist |
| `debezium-outbox-event-router` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/debezium-cdc-streaming-pack/build.mjs
node examples/debezium-cdc-streaming-pack/verify.mjs
```
