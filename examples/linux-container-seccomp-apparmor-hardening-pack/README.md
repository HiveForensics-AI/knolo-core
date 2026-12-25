# Container Runtime Security: Seccomp, User Namespaces & Read-Only RootFS Knowledge Pack

Original Apache-2.0 engineering runbook covering Kubernetes Pod Security Standards (Restricted), Linux user namespaces, seccomp/AppArmor profiles, and capability dropping.

## Included Skills
- `restricted-pod-security-and-capabilities` - Pod Security Restricted Profile, Capability Drops & Non-Root UIDs
- `seccomp-and-user-namespaces` - Seccomp Syscall Filtering & Linux User Namespace Remapping
- `distroless-images-and-runtime-drift` - Distroless Base Images, Ephemeral Debuggers & Drift Detection

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: dd71e455a7bc4911b5571ea55a571ed4db233eb371bf38fb7378db8e1a06ae09`)
- Verified `stateRoot`: `sha256-6376b3634a284d433883e455dbb54b315ae8db54ef2e112958e2ffcd84aa7392`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/linux-container-seccomp-apparmor-hardening-pack/build.mjs
node examples/linux-container-seccomp-apparmor-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
