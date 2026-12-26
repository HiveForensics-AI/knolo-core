---
name: litestream-restore-drills-and-exec-wrapper
description: Recover cleanly on ephemeral containers with litestream restore -if-db-not-exists, litestream replicate -exec, and automated PRAGMA integrity_check drills.
---
# Automated Restore & Container Lifecycle

## Disaster Recovery
- In container entrypoints, run `litestream restore -if-db-not-exists -if-replica-exists /data/app.db` before starting the app via `exec litestream replicate -exec "./app"` so `SIGTERM` flushes the final WAL frames before exit.
- Never overwrite an existing non-empty local database blindly during restarts; verify volume mount health first to avoid stale-replica clobbering.
- Run automated weekly point-in-time restore drills (`litestream restore -timestamp ... -o /tmp/check.db && sqlite3 /tmp/check.db 'PRAGMA integrity_check;'`) in CI.
