# LINSTOR & DRBD9 Replicated Block Storage, Quorum Fencing & Kubernetes CSI Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering LINSTOR/DRBD9 3-way quorum tiebreakers, thin LVM/ZFS storage pools, split-brain prevention, and Piraeus CSI topology.

## Included Skills
- `quorum-and-diskless-tiebreaker-fencing` - DRBD9 Quorum, Auto-Tiebreaker & Split-Brain Prevention
- `storage-pool-thin-provisioning-and-network-separation` - Dedicated Replication Networks & Thin-Pool Capacity Guardrails
- `csi-topology-and-safe-node-evacuation` - CSI Topology-Aware Scheduling & Safe Satellite Evacuation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b49ed325e70ff81fe00b7057a1e0d9097d1befda60f782cca2d4b9da78cd5eb1`)
- Verified `stateRoot`: `sha256-aa59de7b31455fe729941ef88f4f2af00e695b7288f0fa842fd12ffd3da3ff74`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/linstor-drbd-kubernetes-replicated-storage-pack/build.mjs
node examples/linstor-drbd-kubernetes-replicated-storage-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
