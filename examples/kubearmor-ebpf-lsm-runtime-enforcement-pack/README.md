# CNCF KubeArmor eBPF/LSM Runtime Enforcement, Audit-First Policies & Zero-Trust Container Hardening Knowledge Pack

Original Apache-2.0 engineering runbook covering KubeArmor AppArmor/SELinux/BPFLSM enforcement, Audit-before-Block rollouts, binary allowlisting, and SIEM telemetry.

## Included Skills
- `audit-first-rollout-and-lsm-verification` - Kernel LSM Verification & Audit-First Policy Rollouts
- `process-file-network-least-privilege` - Least-Privilege Process, File & Token Protection Rules
- `host-policies-and-siem-alert-routing` - Host-Level Hardening Guardrails & SIEM Alert Integration

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8fb64f1ab11b9df424c240835943552a63e1127c8c685f9bb0c5d137a75cb1e1`)
- Verified `stateRoot`: `sha256-0ac15161053028fd394e202156cecd0ba01cbfece88f31fc3c9450b27a6529d6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubearmor-ebpf-lsm-runtime-enforcement-pack/build.mjs
node examples/kubearmor-ebpf-lsm-runtime-enforcement-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
