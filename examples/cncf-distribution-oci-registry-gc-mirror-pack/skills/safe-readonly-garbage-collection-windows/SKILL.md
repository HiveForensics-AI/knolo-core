---
name: safe-readonly-garbage-collection-windows
description: Switch CNCF Distribution to storage.maintenance.readonly before running registry garbage-collect --delete-untagged.
---
# Safe Read-Only Registry Garbage Collection Windows

## Operational Guidance
- Always enable storage.maintenance.readonly.enabled=true (or drain write endpoints) before executing registry garbage-collect --delete-untagged /etc/distribution/config.yml so concurrent docker push uploads never have unreferenced blobs deleted mid-flight.
- Run registry garbage-collect --dry-run first after major image retention cleanups to verify reclaimable blob counts and detect broken manifest references.
