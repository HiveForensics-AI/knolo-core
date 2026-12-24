# Meilisearch LMDB Storage, Snapshots & Version Upgrade Dumps

## Operational Rules
- Mount `data.ms` on local NVMe/SSD block storage rather than network filesystems (NFS/EFS), because LMDB relies on POSIX memory-mapped file locking that corrupts over network shares.
- Use scheduled snapshots (`--schedule-snapshot`) for rapid same-version disaster recovery, and export version-portable dumps (`POST /dumps`) before every major or minor Meilisearch engine upgrade.
- Keep at least 2x the active index size in free disk space so LMDB copy-on-write transactions and dump exports never hit `ENOSPC`.
- Monitor task queue backlog (`enqueued` and `processing` counts) and `--max-indexing-memory` limits inside containers to avoid OOM kills during re-indexing.

## Verification Checklist
- Test restoring a dump file onto a staging instance matching the target Meilisearch release before upgrading production.
- Verify disk headroom and `/health` status stay green during peak batch indexing.\n