# GlusterFS Distributed Replicated & Arbiter Volumes, Split-Brain Healing & Mount Tuning Pack

Original Apache-2.0 engineering runbook covering GlusterFS replica-3/arbiter split-brain prevention, self-heal daemon tuning, FUSE client caching, and brick replacement.

## Included Skills
- `replica3-and-arbiter-split-brain-guards` - Replica-3 / Arbiter Quorum & Split-Brain Prevention
- `fuse-client-and-xfs-brick-tuning` - XFS Brick Formatting & FUSE Client Mount Tuning
- `safe-brick-replacement-and-geo-replication` - Zero-Downtime Brick Replacement & Geo-Replication

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e030089882eb40846fa0547aa8513b8104606c35309477ecf44f582c9d89bfd8`)
- Verified `stateRoot`: `sha256-f38e50036163cfb5d0bc88f3eb8fc0a5e7cc6a2599316c0db762644c097279be`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/glusterfs-distributed-replicated-arbiter-volumes-pack/build.mjs
node examples/glusterfs-distributed-replicated-arbiter-volumes-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
