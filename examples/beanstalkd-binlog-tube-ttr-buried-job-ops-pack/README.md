# Beanstalkd Work Queue, Binlog Persistence, TTR/Reserve Timeouts & Buried Job Recovery Pack

Original Apache-2.0 engineering runbook covering Beanstalkd WAL binlog durability, TTR touch heartbeats, tube isolation, buried-job triage, and network lockdown.

## Included Skills
- `binlog-durability-and-fsync-tuning` - WAL Binlog Persistence & Safe Restart Recovery
- `ttr-touch-heartbeats-and-buried-triage` - TTR Deadlines, Touch Heartbeats & Buried Job Inspection
- `loopback-binding-and-tube-isolation` - Private Network Isolation & Per-Priority Tube Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 249a5a3f728534089cf1eb86e595684c14a82ce1686fc2a336c733f4e0827561`)
- Verified `stateRoot`: `sha256-68e783f3049f6a8f59e7f4268ec848d5a92a9afa57d89ec9789f6d3d449427d0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/beanstalkd-binlog-tube-ttr-buried-job-ops-pack/build.mjs
node examples/beanstalkd-binlog-tube-ttr-buried-job-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
