# NGINX Upstream Keepalive, Rate Limiting & TLS/HTTP3 Hardening Knowledge Pack

Apache-2.0 edge-proxy reference pack for NGINX upstream keepalive pools, limit_req burst/nodelay, buffer sizing, and zero-downtime reloads.

## Included Skills
- `nginx-upstream-keepalive-timeouts` - NGINX UpstreamKeepalivePool, HTTP/1.1 Connection Reuse & Timeouts
- `nginx-rate-limit-ddos-buffers` - NGINX limit_req Leaky Bucket, Request Buffers & Header Hardening
- `nginx-tls-http3-reload-safety` - NGINX TLS 1.3, QUIC/HTTP3 & Graceful Worker Shutdowns

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2466fa0ed2e3b192bc30552f9361936916fac11a8d75fe87acb893a74a607535`)
- Verified `stateRoot`: `sha256-271346951d67502b07d73786f782a537a1d424158336f46f97e92ce446e069d9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nginx-upstream-keepalive-http3-pack/build.mjs
node examples/nginx-upstream-keepalive-http3-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
