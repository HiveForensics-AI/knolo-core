# Stolon Cloud-Native PostgreSQL HA, Sentinel/Keeper/Proxy Architecture & Store Resilience Pack

Original Apache-2.0 engineering runbook covering Stolon etcd/Consul/K8s store backends, Keeper fencing, Proxy connection routing, and stolonctl cluster spec tuning.

## Included Skills
- `sentinel-keeper-fencing-and-store-ha` - Sentinel Election, Keeper Convergence & Store Resilience
- `stolon-proxy-routing-and-pgbouncer` - Stolon Proxy Primary Routing & PgBouncer Pairing
- `stolonctl-spec-and-wal-backup-integration` - Declarative stolonctl Cluster Spec & WAL Archiving

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d5d616c660913d0d6b33f83ff04df30dff404d63ff522dd1c928854d8f60c3e3`)
- Verified `stateRoot`: `sha256-8320d7e5923c8e0b767f90f36094f8df2d8b972d178b27f518cc12334116b2e6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/stolon-postgresql-ha-sentinel-keeper-proxy-pack/build.mjs
node examples/stolon-postgresql-ha-sentinel-keeper-proxy-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
