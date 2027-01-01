# Apache HTTP Server 2.4 Event MPM, HTTP/2 (mod_http2), PHP-FPM Proxy & TLS Hardening Pack

Original Apache-2.0 engineering runbook covering Apache httpd mpm_event sizing, mod_http2 + proxy_fcgi decoupling, OCSP stapling, and mod_headers security baselines.

## Included Skills
- `mpm-event-and-proxy-fcgi-decoupling` - mpm_event Concurrency & PHP-FPM proxy_fcgi Decoupling
- `mod-http2-tls13-and-ocsp-stapling` - mod_http2, Modern TLS 1.3 & OCSP Stapling Cache
- `graceful-reloads-and-mod-status-lockdown` - apachectl configtest, Graceful Reloads & mod_status Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 87837f36a3069e50b1bb361ede75d7ee566d87be9dcc5dd60f84825d4386ea58`)
- Verified `stateRoot`: `sha256-15eb8ba74e45903328a7200c74a0935e6d4c64fad929d140212c8060211ca1d4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-httpd-event-mpm-http2-tls-hardening-pack/build.mjs
node examples/apache-httpd-event-mpm-http2-tls-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
