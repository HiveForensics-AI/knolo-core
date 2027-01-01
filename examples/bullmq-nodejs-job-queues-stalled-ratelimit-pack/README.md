# BullMQ Redis Job Queues, Lock Duration, Stalled Checks & Graceful Worker Shutdown Pack

Original Apache-2.0 engineering runbook covering BullMQ Redis noeviction requirement, lockDuration/stalledInterval tuning, rate limiters, and removeOnComplete bounds.

## Included Skills
- `noeviction-and-lock-duration-tuning` - Redis noeviction Mandate & Lock Duration Sizing
- `job-retention-bounds-and-sigterm-drain` - Bounded Job Retention & Graceful SIGTERM Worker Drain

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2a5eba5537bfda93b823a7d028138811feb4b96f6289209b50e6a7d1ec4ad6f2`)
- Verified `stateRoot`: `sha256-61ad21bbe06dbf13ff5dfc5cc88e267f7311e52d9dbaeb6e2a22cd5d5829b5a7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bullmq-nodejs-job-queues-stalled-ratelimit-pack/build.mjs
node examples/bullmq-nodejs-job-queues-stalled-ratelimit-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
