---
name: consumer-polling-and-automated-inbox-workflows
description: Configure consume folder polling on network shares and use deterministic matching rules for tags and storage paths.
---
# Reliable Consumption Pipelines & Deterministic Filing Rules

## Operational Guidance
- Set PAPERLESS_CONSUMER_POLLING (e.g., 30s) and PAPERLESS_CONSUMER_POLLING_DELAY when ingesting scans from NFS/SMB shares where inotify events do not fire reliably.
- Use deterministic regex/literal matching rules and storage path templates ({{ created_year }}/{{ correspondent }}/{{ title }}) alongside PAPERLESS_FILENAME_FORMAT so exported files remain human-browsable without the app.
