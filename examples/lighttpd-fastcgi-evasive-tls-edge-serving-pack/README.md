# lighttpd Ultra-Lightweight Web Server, FastCGI Pooling, TLS 1.3 & Rate-Limit Edge Pack

Original Apache-2.0 engineering runbook covering lighttpd mod_openssl TLS hardening, FastCGI/SCGI multiplexing, mod_deflate caching, and low-RAM embedded/edge tuning.

## Included Skills
- `mod-openssl-tls13-and-hsts` - mod_openssl TLS 1.3, OCSP Stapling & Security Headers
- `fastcgi-and-reverse-proxy-tuning` - FastCGI Process Pooling & mod_proxy Keepalive Tuning
- `mod-deflate-and-access-log-hygiene` - Compressed Static Asset Caching & Structured Logging

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 46f7fd318cf469f7943de11cf6c89c3b8416a4d1119a48434b82ff723735e2e3`)
- Verified `stateRoot`: `sha256-d5e511a1e0743782577064ce4399a52ea4f663baf79b7b1241cb41c5399a5bcc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/lighttpd-fastcgi-evasive-tls-edge-serving-pack/build.mjs
node examples/lighttpd-fastcgi-evasive-tls-edge-serving-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
