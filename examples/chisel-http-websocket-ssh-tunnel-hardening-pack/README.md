# Chisel Fast TCP/UDP-over-HTTP/WebSocket Tunnel, SSH Host-Key Pinning, --authfile Isolation & Reverse Proxy Pack

Original Apache-2.0 engineering runbook covering Chisel ECDSA host-key fingerprint pinning, regex-scoped --authfile ACLs, HTTPS reverse-proxy compatibility, and keepalive stability.

## Included Skills
- `host-key-fingerprint-pinning-and-authfile-acls` - SSH Fingerprint Pinning & Regex-Scoped --authfile ACLs
- `websocket-proxy-headers-and-keepalive-tuning` - WebSocket Reverse Proxy Timeouts & Keepalive Stability
- `socks5-restriction-and-retry-backoff` - Minimal Tunnel Surface & Bounded Reconnect Backoff

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 74772fb97a9f2a5be91110bff871ef36b935a8dd952185c7ab6b6e8bacafca66`)
- Verified `stateRoot`: `sha256-f84cef5ba87c233e72978ccf199c8ce814abf58c66d810483404eb7132a0b118`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/chisel-http-websocket-ssh-tunnel-hardening-pack/build.mjs
node examples/chisel-http-websocket-ssh-tunnel-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
