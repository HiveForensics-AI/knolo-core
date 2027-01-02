# MariaDB Galera Cluster Quorum, wsrep_flow_control Stall Prevention & IST vs SST Knowledge Pack

Synchronous multi-master MariaDB Galera operations covering odd-node quorum/garbd, flow-control bottleneck diagnosis, gcache sizing for IST, and write-conflict hygiene.

## Included Skills
- `galera-quorum-garbd-and-bootstrap` - Odd-Node Quorum (3+ or garbd), Primary Component Protection & Safe Bootstrap
- `galera-flow-control-and-gcache-ist` - wsrep_flow_control_paused Alerts, gcache.size for Fast IST & Avoiding Huge Transactions
- `galera-single-writer-routing-and-deadlocks` - ProxySQL Single-Writer Routing, Certification Deadlocks & RSU vs TOI DDL

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ba05638a5b631e80228af83448e6119dedaf96efe4c54df577cb3e5d98ed0341`)
- Verified `stateRoot`: `sha256-f2c9f17efd897f198290b10ded92763337c9d9c754f4697a51f4c3c392fb4360`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/mariadb-galera-wsrep-flow-control-pack/build.mjs
node examples/mariadb-galera-wsrep-flow-control-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
