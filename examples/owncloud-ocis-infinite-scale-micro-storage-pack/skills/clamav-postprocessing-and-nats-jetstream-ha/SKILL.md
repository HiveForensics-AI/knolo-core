---
name: clamav-postprocessing-and-nats-jetstream-ha
description: Enable oCIS asynchronous ClamAV post-processing via NATS JetStream and monitor full-text Tika search indexing.
---
# Async ClamAV Scanning, NATS JetStream & Search Indexing

## Operational Guidance
- Wire the oCIS antivirus service to ClamAV over NATS JetStream asynchronous post-processing so uploaded files are scanned and quarantined cleanly without stalling WebDAV uploads.
- Monitor NATS JetStream stream backlog, search-index rebuild status, and proxy TLS/CORS headers during rolling container upgrades.
