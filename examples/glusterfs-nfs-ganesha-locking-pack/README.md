# NFS-Ganesha & Clustered File Exports, NLM/NFSv4 Locking & Split-Brain Heal Checks Knowledge Pack

Clustered POSIX/NFS file-storage engineering for NFS-Ganesha FSAL exports, NFSv4 lease grace periods, GlusterFS quorum/split-brain prevention, and mount timeouts.

## Included Skills
- `nfs-ganesha-nfsv4-leases-and-grace` - NFSv4.1+ Exports, Lease Grace Recovery & Root Squash Security
- `glusterfs-replica3-quorum-and-split-brain` - Replica-3 / Arbiter Quorum, Prohibiting Replica-2 & Proactive Heal Monitoring
- `nfs-client-mount-hard-intr-and-rsize` - Hard vs Soft NFS Mounts, nconnect Parallelism & Attribute Cache Consistency

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a6ec3c93b5b9ce0c25bca8e8633bcc9cf7efe6b87e20127b631564f59c114a75`)
- Verified `stateRoot`: `sha256-536c1008b469bfad311fd56f03af843720a50052bcd4e1439de05c3c7cc13301`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/glusterfs-nfs-ganesha-locking-pack/build.mjs
node examples/glusterfs-nfs-ganesha-locking-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
