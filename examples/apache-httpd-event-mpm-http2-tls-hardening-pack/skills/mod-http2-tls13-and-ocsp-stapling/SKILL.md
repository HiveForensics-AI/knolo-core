---
name: mod-http2-tls13-and-ocsp-stapling
description: Serve multiplexed HTTP/2 over hardened TLS without blocking SSL handshakes.
---
# mod_http2, Modern TLS 1.3 & OCSP Stapling Cache

## Operational Guidance
- Enable Protocols h2 http/1.1, SSLProtocol -all +TLSv1.2 +TLSv1.3, SSLHonorCipherOrder off (for TLS 1.3), and SSLUseStapling on backed by shmcb SSLStaplingCache.
- Disable ServerTokens Prod and ServerSignature Off while adding HSTS, CSP, X-Content-Type-Options, and Referrer-Policy via mod_headers.
