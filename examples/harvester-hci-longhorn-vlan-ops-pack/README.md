# Harvester HCI Kubernetes-Native Virtualization, Longhorn Volume Policies & VLAN Networking Knowledge Pack

Original Apache-2.0 engineering runbook covering Harvester 3-node HCI quorum, Longhorn storage replica/NVMe tuning, Multus VLAN VM networks, and rolling upgrades.

## Included Skills
- `hci-node-quorum-and-upgrade-readiness` - Harvester HCI Quorum & Pre-Upgrade Readiness Checks
- `vlan-cluster-networks-and-bonding` - NIC Bonding, ClusterNetworks & End-to-End VLAN MTU Hygiene
- `longhorn-v2-backups-and-rancher-csi` - Scheduled Off-Cluster VM Backups & Guest-Cluster Integration

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: be6031ca0166372a90ea55b57ff1c8028b13b1286d111621885c2a7ace4617d5`)
- Verified `stateRoot`: `sha256-7975d3151d98bf2bb2cdd409ef5f22e0aa1ed6dfe150fcf77394c793a2790814`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/harvester-hci-longhorn-vlan-ops-pack/build.mjs
node examples/harvester-hci-longhorn-vlan-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
