# Redis Sentinel Quorum Sizing, min-replicas-to-write & Client-Side Failover Discovery Knowledge Pack

High-availability Redis operations for 3/5-node Sentinel quorums, split-brain write-loss mitigation, client Sentinel discovery, and failover timing budgets.

## Included Skills
- `redis-sentinel-quorum-and-split-brain` - Odd Sentinel Quorums, min-replicas-to-write & Preventing Partitioned Master Writes
- `redis-sentinel-timers-and-client-discovery` - down-after-milliseconds, failover-timeout & Native Sentinel-Aware Clients
- `redis-sentinel-auth-tls-and-drills` - Sentinel ACL/Auth Parity, TLS Replication & Scheduled SENTINEL FAILOVER Drills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c1ef2e068d5d8a45d5f2e3d297c07baeb63447bbb87f03f7b6e15640611576fe`)
- Verified `stateRoot`: `sha256-fc26d453cda9fa7ea3cb5bd3f2cb48ef7272bb395e7d7529f5b590c43d55b1d5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/redis-sentinel-quorum-min-replicas-pack/build.mjs
node examples/redis-sentinel-quorum-min-replicas-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
