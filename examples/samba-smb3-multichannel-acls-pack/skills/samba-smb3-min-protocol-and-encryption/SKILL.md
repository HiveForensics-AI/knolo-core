---
name: samba-smb3-min-protocol-and-encryption
description: Harden Samba file servers against EternalBlue and relay attacks by enforcing server min protocol = SMB3_02, disabling NTLMv1, and requiring SMB encryption.
---
# Samba SMB3 Security Baseline

## Protocol Hardening
- Enforce `server min protocol = SMB3_02` (or `SMB3_11`), `client min protocol = SMB3_02`, `ntlm auth = disabled` (or `ntlmv2-only` if Kerberos is unavailable), and `server signing = mandatory` in `smb.conf` on every `samba` server—never re-enable SMB1 (`NT1`).
- Set `smb encrypt = required` on sensitive shares (finance, HR, backups) using AES-128-GCM/AES-256-GCM hardware-accelerated ciphers.
- Validate every `smb.conf` change with `testparm -s` before running `smbcontrol all reload-config`.
