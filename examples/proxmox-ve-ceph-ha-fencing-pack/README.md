# Proxmox VE Corosync Quorum, HA Fencing & Hyper-Converged Ceph Storage Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering Proxmox VE odd-node Corosync networks, watchdog HA fencing, Ceph OSD/network separation, and PBS verified backups.

## Included Skills
- `corosync-quorum-and-watchdog-fencing` - Corosync Network Isolation, Odd-Node Quorum & HA Fencing
- `ceph-public-cluster-networks-and-osd-limits` - Hyper-Converged Ceph Network Isolation & OSD Reliability
- `proxmox-backup-server-verify-and-prune` - PBS Incremental Backups, Cryptographic Verify & Restore Drills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f927b628d43359f6afc5cb4cc9401a729b1101ca2529868445634e8661a1c92b`)
- Verified `stateRoot`: `sha256-84a106d4aaa279215347e14a6ddca8c245a4b632794e2704b8fbe734f0b98335`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/proxmox-ve-ceph-ha-fencing-pack/build.mjs
node examples/proxmox-ve-ceph-ha-fencing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
