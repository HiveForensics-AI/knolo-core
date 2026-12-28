# Azure AKS Cilium Dataplane, Entra Workload Identity & Ephemeral OS Disks Knowledge Pack

Production Azure Kubernetes Service engineering for AKS Azure CNI Powered by Cilium, Microsoft Entra Workload Identity, Ephemeral OS Disks, and safe upgrade channels.

## Included Skills
- `aks-cilium-cni-and-overlay-networking` - Azure CNI Overlay + Cilium eBPF Dataplane & Eliminating Subnet IP Exhaustion
- `aks-entra-workload-identity-and-acr` - Entra Workload Identity Over Legacy Pod Identity, OIDC Issuer & ACR Managed Pulls
- `aks-ephemeral-os-disks-and-upgrades` - Ephemeral OS Disks for Fast Node Provisioning, Planned Maintenance & Surge Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7a180beca2f82ff784ff096af91457fbd46ce1fb4e681b524435d3d439133698`)
- Verified `stateRoot`: `sha256-38e082cb80bc2092b0f423141f992166bebe75348b4573040d6194e44f76c448`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/azure-aks-cilium-workload-identity-pack/build.mjs
node examples/azure-aks-cilium-workload-identity-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
