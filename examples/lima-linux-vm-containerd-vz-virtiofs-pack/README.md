# CNCF Lima Linux Virtual Machines on macOS/Linux, Apple Virtualization.framework (vz), virtiofs & containerd Knowledge Pack

Original Apache-2.0 engineering runbook covering Lima declarative lima.yaml templates, vz + virtiofs I/O performance, read-only host mounts, and rootless containerd.

## Included Skills
- `vz-virtiofs-and-pinned-image-digests` - High-Speed vz + virtiofs Mounts & Checksum-Pinned VM Images
- `readonly-mounts-and-port-forwarding-hygiene` - Least-Privilege Host Mounts & Scoped Port Forwarding
- `rootless-containerd-and-rosetta-emulation` - Rootless containerd, Rosetta 2 Emulation & Disk Sizing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 919799d1a906055109157d3001a77720e771c0f0117e674b24145567da3c78dd`)
- Verified `stateRoot`: `sha256-338aa06284728f43c541db109f119e74bb5c636c088ad23da651e8c98a738c1e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/lima-linux-vm-containerd-vz-virtiofs-pack/build.mjs
node examples/lima-linux-vm-containerd-vz-virtiofs-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
