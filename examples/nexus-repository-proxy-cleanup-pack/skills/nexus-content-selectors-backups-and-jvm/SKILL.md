---
name: nexus-content-selectors-backups-and-jvm
description: Secure CI publishing and ensure disaster recovery in Sonatype Nexus using narrow Content Selectors, synchronized DB+Blob backups, and PostgreSQL backends.
---
# Security Scoping & Backup Consistency

## Operations
- Restrict CI publish accounts using **Content Selectors** + dedicated Privileges scoped strictly to one repo and coordinate prefix (e.g. `format == "maven2" and path =^ "/com/mycorp/payments/"`), disabling anonymous access in private enterprise deployments.
- Migrate off legacy embedded OrientDB/H2 onto **PostgreSQL** (`nexus.datastore.enabled=true`) and coordinate PostgreSQL backups tightly with Blob Store snapshots (`Admin - Export databases for backup` / S3 versioning) so metadata and blobs stay consistent.
- Size JVM heap (`-Xms`/`-Xmx`) and direct memory (`-XX:MaxDirectMemorySize`) carefully inside containers leaving OS page cache headroom.
