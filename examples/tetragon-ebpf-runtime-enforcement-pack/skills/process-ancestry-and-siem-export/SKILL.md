---
name: process-ancestry-and-siem-export
description: Correlate Tetragon process_exec ancestry trees with Kubernetes pod metadata and bounded JSON log rotation.
---
# Kubernetes Process Ancestry & Bounded Telemetry Export

## Operational Guidance
- Enable `enable-process-ancestors` and `process-cache-size` sizing proportional to node pod density so every `process_kprobe` alert carries the full parent binary chain (`containerd-shim -> nginx -> sh -> curl`) plus pod UID and image digest.
- Cap `export-file-max-size-mb` and `export-file-max-backups` on Tetragon JSON logs and set `export-rate-limit` per node so noisy crash-looping pods cannot starve node disk I/O or flood downstream SIEM ingestion.
