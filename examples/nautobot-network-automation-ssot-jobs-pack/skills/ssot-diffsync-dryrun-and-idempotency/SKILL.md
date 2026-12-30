---
name: ssot-diffsync-dryrun-and-idempotency
description: Run Nautobot SSoT DiffSync integration jobs in dry-run mode first with deterministic object matching keys.
---
# Idempotent SSoT DiffSync Jobs & Dry-Run Change Previews

## Operational Guidance
- Build Nautobot Single Source of Truth (SSoT) integrations using DiffSync with explicit dry_run support and stable natural keys (device hostname, prefix+namespace, interface name) so operators preview exact create/update/delete diffs before mutating inventory.
- Define clear system-of-record ownership per field (for example ServiceNow owns asset tags, Nautobot owns IPAM/BGP) so bidirectional SSoT jobs never fight in endless overwrite loops.
