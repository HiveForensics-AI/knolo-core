# Canonical MicroK8s Lightweight HA Kubernetes, Dqlite Consensus, Addon Pinning & Edge Backup Operations Pack

Original Apache-2.0 engineering runbook covering MicroK8s 3-node Dqlite HA quorum, strict snap channel pinning, MetalLB/Ingress/DNS addons, and etcd/dqlite state snapshots.

## Included Skills
- `ha-dqlite-quorum-and-snap-channel-pinning` - Dqlite 3-Node Quorum & Controlled Snap Upgrade Tracks
- `core-addons-and-containerd-registry-mirrors` - Minimal Addon Surface & Private OCI Registry Configuration
- `dqlite-backups-and-certificate-renewal` - Cluster State Backups & Certificate Renewal Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 569e33b6f854b2c7cb8f2ef6c520295a7cbb5d5a48872ad8d4380bd62c07eaf1`)
- Verified `stateRoot`: `sha256-659a958a299a6266f68ec832c3c47dfee3e2cc87b5f187deeaf10ba8d38054b3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/microk8s-ha-dqlite-addons-edge-kubernetes-pack/build.mjs
node examples/microk8s-ha-dqlite-addons-edge-kubernetes-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
