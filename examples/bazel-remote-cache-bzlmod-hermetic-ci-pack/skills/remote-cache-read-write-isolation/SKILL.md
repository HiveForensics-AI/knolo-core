---
name: remote-cache-read-write-isolation
description: Accelerate PR CI builds without exposing production caches to untrusted fork poisoning.
---
# Remote Build Cache Read/Write Isolation & Digest Hygiene

## Operational Guidance
- Configure --remote_cache with --noremote_upload_local_results on pull-request runners and allow cache writes strictly from protected main/release CI jobs.
- Use --remote_download_toplevel (or minimal) on CI workers to skip downloading intermediate artifacts that are already cached remotely.
