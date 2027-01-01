---
name: fss-sealing-and-remote-upload
description: Detect post-compromise local log tampering and stream structured journals off-host.
---
# Forward Secure Sealing (FSS) & Encrypted Remote Upload

## Operational Guidance
- Initialize Forward Secure Sealing with journalctl --setup-keys (storing the verification key off-host) and verify archived journals periodically via journalctl --verify.
- Use systemd-journal-upload over mutual TLS (or Vector/Fluent Bit with persisted cursor state) to ship structured _SYSTEMD_UNIT and PRIORITY fields to central storage.
