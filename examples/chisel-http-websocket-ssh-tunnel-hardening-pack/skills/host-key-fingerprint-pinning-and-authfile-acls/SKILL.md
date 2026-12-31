---
name: host-key-fingerprint-pinning-and-authfile-acls
description: Pin Chisel server SSH key fingerprints on every client and scope each user's allowed tunnel targets via --authfile.
---
# SSH Fingerprint Pinning & Regex-Scoped --authfile ACLs

## Operational Guidance
- Persist the Chisel server's ECDSA private key via --keyfile (never ephemeral random keys) and pass --fingerprint <sha256> on every chisel client so MITM proxies cannot intercept the SSH-over-WebSocket handshake.
- Use --authfile users.json with strict per-user regex remote allowlists (e.g., ['^127\.0\.0\.1:5432$']) instead of open --reverse wildcards that would allow arbitrary lateral port forwarding.
