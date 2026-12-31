---
name: pull-based-offsite-sync-and-ransomware-isolation
description: Use pull-based PBS Sync Jobs from a remote hardened server to isolate offsite backups from primary cluster compromise.
---
# Pull-Based Offsite Sync & Namespace Isolation

## Operational Guidance
- Configure the offsite PBS instance to pull backups from the primary PBS over a read-only DatastoreReader API token instead of pushing from primary, preventing lateral wipe of offsite copies.
- Segregate production, staging, and tenant backups into distinct PBS namespaces with independent retention policies and email/webhook failure alerts.
