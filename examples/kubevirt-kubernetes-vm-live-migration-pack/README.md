# KubeVirt VirtualMachineInstance Lifecycle, Live Migration Policies & CDI Storage Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering KubeVirt VM/VMI scheduling, RWX storage live-migration guardrails, and Multus/OVN-Kubernetes VM networking.

## Included Skills
- `rwx-storage-and-live-migration-policies` - KubeVirt RWX Block Storage & Safe Live-Migration Policies
- `cpu-model-numa-and-memory-pinning` - Homogeneous CPU Models & Predictable VM QoS Sizing
- `vm-networking-and-guest-agent-readiness` - KubeVirt VM Networking & Guest-Agent Health Verification

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5b7dff92ae50bdd6197063d12592086fa1c93aa80adfd396aaee5e0ad0df024f`)
- Verified `stateRoot`: `sha256-2804787c08dc06a18dc4d86c07668c5e7a47d8d2493b2cb571fe96aa159da202`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubevirt-kubernetes-vm-live-migration-pack/build.mjs
node examples/kubevirt-kubernetes-vm-live-migration-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
