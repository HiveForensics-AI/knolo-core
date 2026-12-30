# Kubescape Kubernetes Admission Guardrails, Runtime eBPF Reachability & NSA/CIS Compliance Knowledge Pack

Original Apache-2.0 engineering runbook covering Kubescape CI manifest scanning, in-cluster operator relevancy filtering with eBPF, and exception-managed compliance baselines.

## Included Skills
- `ci-manifest-and-helm-policy-gates` - Shift-Left Kubescape Manifest & Helm Policy Gates
- `ebpf-runtime-reachability-filtering` - Runtime eBPF Relevancy & Reachable CVE Prioritization
- `rbac-attack-path-and-admission-enforcement` - RBAC Attack-Path Triage & Safe Admission Enforcement

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: cabd5023fe3c669536ec29039853676006245581f97823280344085bdcb9e48b`)
- Verified `stateRoot`: `sha256-d5ec6a3da4657ebbbd363fcf9f6d9ccaebabb15930eba3205f75e9463f3b406b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubescape-kubernetes-security-posture-pack/build.mjs
node examples/kubescape-kubernetes-security-posture-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
