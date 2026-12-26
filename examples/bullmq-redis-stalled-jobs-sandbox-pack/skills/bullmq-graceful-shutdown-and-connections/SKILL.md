---
name: bullmq-graceful-shutdown-and-connections
description: Prevent in-flight job drops during Kubernetes deploys by handling SIGTERM with worker.close() and configuring maxRetriesPerRequest: null.
---
# Graceful Shutdown & Redis Connection Rules

## Deployment Safety
- Pass `maxRetriesPerRequest: null` on IORedis connections used by `Worker` and `QueueEvents` so transient Redis failovers pause cleanly instead of crashing workers.
- Hook `SIGTERM`/`SIGINT` to `await worker.close()` (paired with Kubernetes `terminationGracePeriodSeconds` exceeding `lockDuration`) so active jobs finish before pod termination.
- Keep job payloads small (store large blobs in S3/DB and pass only object IDs) to minimize Redis memory and network serialization cost.
