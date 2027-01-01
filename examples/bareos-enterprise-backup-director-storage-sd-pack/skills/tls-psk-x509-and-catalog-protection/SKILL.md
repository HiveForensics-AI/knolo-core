---
name: tls-psk-x509-and-catalog-protection
description: Encrypt backup traffic in transit and keep the PostgreSQL catalog recoverable off-host.
---
# Director/SD/FD TLS Hardening & Catalog Backup Safety

## Operational Guidance
- Enforce TLS Enable = yes and TLS Require = yes across Director, Storage Daemon, and File Daemons (using native TLS-PSK or internal CA X.509 certs).
- Schedule BackupCatalog after all nightly jobs with a separate write-bootstrap (.bsr) file copied off-site so bare-metal catalog recovery never needs slow volume scans.
