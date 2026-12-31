---
name: document-exporter-and-sanity-checker-backups
description: Run document_exporter --zip/--delete and document_sanity_checker regularly to guarantee lossless archive integrity.
---
# Lossless document_exporter Backups & Sanity Check Drills

## Operational Guidance
- Schedule python3 manage.py document_exporter /export --delete --compare-checksums (encrypted offsite with restic/rclone) so originals, PDF/A archives, metadata manifests, and thumbnails restore cleanly across versions.
- Run python3 manage.py document_sanity_checker weekly to verify every database document record matches its on-disk SHA-256 checksum and archive file.
