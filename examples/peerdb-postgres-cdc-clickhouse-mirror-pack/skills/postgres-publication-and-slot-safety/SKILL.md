---
name: postgres-publication-and-slot-safety
description: Scope PostgreSQL publications to explicit tables with REPLICA IDENTITY and bounded max_slot_wal_keep_size.
---
# PostgreSQL Logical Publication Scoping & WAL Slot Protection

## Operational Guidance
- Create explicit PostgreSQL publications listing only required replicated tables (never FOR ALL TABLES blindly) and confirm every mirrored table has a primary key or explicit REPLICA IDENTITY so UPDATE/DELETE CDC records stay unambiguous.
- Configure max_slot_wal_keep_size on the source PostgreSQL instance and alert on pg_replication_slots lag bytes so a paused PeerDB mirror cannot fill source pg_wal storage.
