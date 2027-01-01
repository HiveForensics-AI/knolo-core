---
name: tls-encryption-and-catalog-bsr-dr
description: Encrypt Director/SD/FD streams and keep Catalog recovery fast even after total Director loss.
---
# End-to-End Daemon TLS & Off-Site Catalog Bootstrap Files

## Operational Guidance
- Enable TLS Enable = yes, TLS Require = yes, and TLS Verify Peer = yes across bacula-dir, bacula-sd, and bacula-fd configs with internal PKI certs.
- Run a post-backup Catalog dump job with Write Bootstrap copied off-host (e.g., to encrypted S3/email) so bextract/bscan can rebuild the PostgreSQL/MySQL catalog rapidly.
