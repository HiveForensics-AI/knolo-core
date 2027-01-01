# Gunicorn & Uvicorn Production WSGI/ASGI Workers, Graceful Timeouts, Lifespan & Limits Pack

Original Apache-2.0 engineering runbook covering Gunicorn+UvicornWorker sizing, tmpfs worker_tmp_dir, max_requests jitter, proxy-headers trust, and graceful shutdown.

## Included Skills
- `worker-sizing-and-tmpfs-heartbeat` - Worker Sizing, UvicornWorker & /dev/shm Heartbeats
- `timeouts-keepalive-and-graceful-drain` - Graceful Shutdown, Keep-Alive Alignment & Request Limits
- `forwarded-allow-ips-and-structured-logs` - Trusted Proxy Headers & Structured JSON Access Logs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b772ac22827adb3c38edba5a47a70111224437b47b67897015d98a0f926dfe02`)
- Verified `stateRoot`: `sha256-3a97a4c0c4d812b53ec9dd7dc58b8bffd627ac582c05e5339b8c1a862133b391`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gunicorn-uvicorn-asgi-worker-lifecycle-tuning-pack/build.mjs
node examples/gunicorn-uvicorn-asgi-worker-lifecycle-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
