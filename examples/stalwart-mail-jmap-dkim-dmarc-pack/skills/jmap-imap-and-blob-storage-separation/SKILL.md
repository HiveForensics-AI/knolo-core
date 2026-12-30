---
name: jmap-imap-and-blob-storage-separation
description: Back Stalwart HA deployments with PostgreSQL/FoundationDB metadata and S3 object-storage message blobs.
---
# Metadata/Blob Separation & S3 Storage Scaling

## Operational Guidance
- Store Stalwart message metadata and full-text indexes on transactional backends (PostgreSQL/RocksDB/FoundationDB) while offloading large email attachments and raw MIME blobs to encrypted S3-compatible object storage.
- Enable Stalwart built-in spam classifier training, greylisting, and per-account outbound rate limits so a single compromised mailbox cannot burn domain IP reputation.
