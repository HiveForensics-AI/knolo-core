# NGINX Upstream Keepalive, HTTP/3 QUIC, Rate-Limit Zones & Buffer Tuning Pack

Original Apache-2.0 engineering runbook covering NGINX upstream keepalive pools, limit_req_zone burst/nodelay, proxy_buffering safety, and worker_rlimit_nofile.

## Included Skills
- `upstream-keepalive-and-buffer-tuning` - Upstream Keepalive Pools & Slow-Client Buffer Isolation
- `rate-limiting-and-tls-session-hygiene` - limit_req_zone Leaky-Bucket Controls & TLS 1.3 Tuning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 428aca4ca6609a3a8ddad257b1a0ef35c6fdd8f523c6a4a3042a3c61a207dfa6`)
- Verified `stateRoot`: `sha256-3c3c5b23a0cc481e55b51553c820fc8e0e72e2126dc220c64bf6c534c8a0a9dc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nginx-openresty-keepalive-quic-hardening-pack/build.mjs
node examples/nginx-openresty-keepalive-quic-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
