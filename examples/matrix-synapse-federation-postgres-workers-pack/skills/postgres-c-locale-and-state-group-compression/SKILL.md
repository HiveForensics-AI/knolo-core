---
name: postgres-c-locale-and-state-group-compression
description: Initialize Synapse PostgreSQL with C/UTF-8 collation and run rust-synapse-compress-state to curb DB bloat.
---
# PostgreSQL C-Collation & Synapse State-Group Compression

## Operational Guidance
- Create the Synapse PostgreSQL database with ENCODING 'UTF8' LC_COLLATE='C' LC_CTYPE='C' TEMPLATE=template0 (never SQLite in production) so room/user index scans remain fast and glibc upgrades cannot corrupt indexes.
- Schedule rust-synapse-compress-state and automated media_retention / remote_media_lifetime policies so federated rooms and cached remote attachments do not consume terabytes of disk.
