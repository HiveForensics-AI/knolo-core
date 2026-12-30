---
name: streaming-wal-and-replication-slots
description: Pair Barman pg_receivewal streaming replication slots with archive_command fallback for near-zero RPO.
---
# Barman Streaming WAL Archiving & Replication Slot Guardrails

## Operational Guidance
- Enable streaming_archiver=on with a dedicated Barman physical replication slot (create-slot) alongside archiver=on so partial WAL segments stream continuously for near-zero RPO while archive_command remains a safety net.
- Set max_slot_wal_keep_size on PostgreSQL and alert immediately on barman check failures so a disconnected Barman host cannot retain WAL indefinitely and fill the primary pg_wal disk.
