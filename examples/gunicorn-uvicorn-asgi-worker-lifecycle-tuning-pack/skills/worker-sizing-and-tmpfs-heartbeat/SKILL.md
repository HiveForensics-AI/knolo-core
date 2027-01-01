---
name: worker-sizing-and-tmpfs-heartbeat
description: Eliminate mysterious container worker freezes and right-size ASGI/WSGI concurrency.
---
# Worker Sizing, UvicornWorker & /dev/shm Heartbeats

## Operational Guidance
- Set --worker-tmp-dir /dev/shm in Docker/Kubernetes so Gunicorn worker heartbeat files never stall on overlayfs disk flushes.
- Size ASGI UvicornWorker counts near CPU core count (rather than oversized thread pools) and configure --max-requests with --max-requests-jitter to prevent synchronized memory-leak recycles.
