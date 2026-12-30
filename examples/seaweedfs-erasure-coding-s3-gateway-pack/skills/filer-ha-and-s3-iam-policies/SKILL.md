---
name: filer-ha-and-s3-iam-policies
description: Back SeaweedFS Filer with HA PostgreSQL/etcd/Cassandra stores and enforce scoped S3 IAM identities.
---
# Filer Metadata High Availability & Scoped S3 Gateway IAM

## Operational Guidance
- Avoid embedded LevelDB for multi-node Filer HA; back stateless Filer replicas with PostgreSQL, MySQL, or Cassandra/TiKV and sync cross-cluster buckets cleanly using weed filer.sync.
- Configure weed s3 -config=s3.json (or dynamic IAM API) with per-bucket least-privilege actions (Read, Write, List) and TLS termination instead of exposing unauthenticated S3 or Filer ports.
