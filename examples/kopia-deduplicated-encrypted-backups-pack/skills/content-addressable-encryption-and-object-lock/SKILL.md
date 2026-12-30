---
name: content-addressable-encryption-and-object-lock
description: Initialize Kopia repositories with strong AEAD encryption and S3 Object Lock immutability against ransomware.
---
# Kopia AEAD Encryption & Ransomware-Resistant S3 Object Lock

## Operational Guidance
- Create Kopia repositories with `AES256-GCM-HMAC-SHA256` (or `CHACHA20-POLY1305-HMAC-SHA256`) and store the repository password and `kopia.repository` config hash in an offline password manager separate from the backup host.
- Enable S3 Object Lock (Compliance or Governance mode) with Kopia's `--retention-mode` and `--retention-period` so compromised client credentials can append new snapshots but cannot delete or shorten existing pack blobs.
