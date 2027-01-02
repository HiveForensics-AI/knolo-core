# AWS Aurora Blue/Green Deployments, Fast Failover & Reader Endpoint Routing Knowledge Pack

Production AWS Aurora PostgreSQL/MySQL operations for Blue/Green zero-downtime upgrades, RDS Proxy fast failover, and reader load balancing.

## Included Skills
- `aurora-blue-green-upgrades-and-switchover` - Aurora Blue/Green Major Upgrades, Switchover Guardrails & Parameter Parity
- `aurora-fast-failover-and-rds-proxy` - RDS Proxy Failover Pinning Avoidance, Driver TTL=1s & Writer Verification
- `aurora-reader-endpoints-and-io-optimized` - Custom Reader Endpoints, Auto-Scaling Lag Limits & Standard vs I/O-Optimized

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 73b2197ed125d1c521590d4abcd1d91d212ca6766c4982120d2c388223937797`)
- Verified `stateRoot`: `sha256-df9cda9b7c51dbe30fe436938a13ee83e08108dd583e4699cea8d29b0a072a88`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-rds-aurora-blue-green-failover-pack/build.mjs
node examples/aws-rds-aurora-blue-green-failover-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
