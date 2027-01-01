# Infinispan Distributed Cache & Data Grid, JGroups Discovery, Cross-Site XSite & Hot Rod Pack

Original Apache-2.0 engineering runbook covering Infinispan JGroups transport tuning, distributed cache owners, Hot Rod TLS/SCRAM auth, and cross-site active/passive replication.

## Included Skills
- `jgroups-discovery-and-partition-handling` - JGroups Stack Tuning & Partition Handling Modes
- `owners-eviction-and-xsite-replication` - Cache Owners, Bounded Memory & Cross-Site (XSite) Sync
- `hot-rod-tls-rbac-and-metrics` - Hot Rod Client TLS, Role-Based Auth & Prometheus Metrics

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 940190dd966781953779ebdacddab1849f8b2b609b869bd0fbf8eae0c41daadc`)
- Verified `stateRoot`: `sha256-022aa19137470a03de10ebdc709c7f34abaaeb304d7f217eda6bf728554047c4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/infinispan-clustered-cache-cross-site-jgroups-pack/build.mjs
node examples/infinispan-clustered-cache-cross-site-jgroups-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
