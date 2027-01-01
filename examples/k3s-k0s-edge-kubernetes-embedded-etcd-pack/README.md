# K3s Lightweight Kubernetes Embedded etcd HA, Air-Gap Bundles & Upgrade Pack

Original Apache-2.0 engineering runbook covering K3s embedded etcd snapshots to S3, system-upgrade-controller automated patching, flannel WireGuard, and edge sizing.

## Included Skills
- `embedded-etcd-s3-snapshots-and-quorum` - Embedded etcd S3 Snapshots & 3-Node Control-Plane Quorum
- `system-upgrade-controller-and-wireguard` - Declarative Upgrades & Encrypted Flannel WireGuard

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2cce6f650b35803b35475cc6e041bf782f2ea6bcdcc7349338b804934c5d6b0b`)
- Verified `stateRoot`: `sha256-e9dd4280524fdfd03bcf26976778def0973f486854f4cb8d0f08c68156752d81`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/k3s-k0s-edge-kubernetes-embedded-etcd-pack/build.mjs
node examples/k3s-k0s-edge-kubernetes-embedded-etcd-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
