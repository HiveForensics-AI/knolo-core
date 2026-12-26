---
name: squid-ssl-bump-peek-and-splice
description: Filter HTTPS destinations by TLS SNI in Squid without breaking certificate pinning by preferring peek-and-splice over full bump.
---
# TLS SNI Peek-and-Splice vs Bump Rules

## TLS Inspection Hygiene
- Prefer `ssl_bump peek step1` + `ssl_bump splice allowed_sni` + `ssl_bump terminate all` over full TLS decryption (`bump`) for egress allowlisting so HSTS, mTLS, and certificate-pinned SDKs work cleanly.
- Always validate both the HTTP `CONNECT` host and the TLS SNI hostname (`ssl::server_name`) to block domain-fronting bypasses where CONNECT targets an allowed host with a mismatched SNI.
- When full inspection is legally required, isolate an internal intermediate CA, pin short cert lifetimes, and exclude financial/health domains from bumping.
