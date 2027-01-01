# CNCF CRI-O Kubernetes Container Runtime, cgroup v2, Seccomp/AppArmor & Registry Mirrors Pack

Original Apache-2.0 engineering runbook covering CRI-O drop-in config tuning, conmon/crun OCI runtime, registries.conf mirror failover, and crictl debugging.

## Included Skills
- `crun-cgroupv2-and-dropin-configs` - crun Runtime, systemd cgroup v2 & Drop-In Config Hygiene
- `registries-conf-mirrors-and-signature-policy` - registries.conf Pull-Through Mirrors & Signature Policy
- `crictl-triage-and-overlayfs-gc` - crictl Runtime Diagnostics & OverlayFS Disk Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 981d61cb5f925ff19da6924d4978feb56fb9f9298c6f50be0b03da6d2ec01df9`)
- Verified `stateRoot`: `sha256-bbd68153d84b903705be9cbc41f843ae1e5b7dc2559dcd296e058afc3a8343fc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cri-o-kubernetes-runtime-seccomp-cgroups-pack/build.mjs
node examples/cri-o-kubernetes-runtime-seccomp-cgroups-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
