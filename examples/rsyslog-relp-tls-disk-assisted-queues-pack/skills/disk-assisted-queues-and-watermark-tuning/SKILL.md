---
name: disk-assisted-queues-and-watermark-tuning
description: Buffer bursts on disk during central log collector maintenance without stalling local applications.
---
# Disk-Assisted (DA) Action Queues & Watermark Tuning

## Operational Guidance
- Configure action queues with queue.type=LinkedList, queue.filename, queue.maxDiskSpace=2g, queue.saveOnShutdown=on, and explicit high/low watermarks.
- Isolate slow remote forwarding actions in dedicated action queues so an unreachable SIEM never blocks local /var/log writes.
