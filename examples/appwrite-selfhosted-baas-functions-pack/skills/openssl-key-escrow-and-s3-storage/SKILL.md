---
name: openssl-key-escrow-and-s3-storage
description: Escrow _APP_OPENSSL_KEY_V1 securely, offload Appwrite storage to S3, and schedule consistent MariaDB backups.
---
# Immutable OpenSSL Key Escrow & S3 Storage Offload

## Operational Guidance
- Back up _APP_OPENSSL_KEY_V1 in an offline secrets manager immediately after install (losing it permanently breaks encrypted secrets and sessions) and configure _APP_STORAGE_DEVICE=s3 for durable scalable user uploads.
- Restrict Appwrite Console access via _APP_CONSOLE_WHITELIST_ROOT / IP/email allowlists and schedule automated MariaDB dumps plus Redis AOF persistence checks.
