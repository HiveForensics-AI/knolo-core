---
name: credential-vending-and-storage-configs
description: Configure Apache Polaris short-lived STS credential vending per catalog so compute engines never hold static S3 keys.
---
# Polaris Credential Vending & Scoped Object-Storage Boundaries

## Operational Guidance
- Bind each Apache Polaris catalog to an explicit storage-type IAM role with narrow ALLOWED_LOCATIONS prefixes so Spark, Trino, and Flink receive short-lived STS tokens scoped solely to authorized table directories.
- Enforce catalog-level external vs internal distinction explicitly so read-only external mirrors cannot accidentally execute destructive table metadata drops.
