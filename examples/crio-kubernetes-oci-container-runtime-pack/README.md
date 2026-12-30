# CRI-O Kubernetes Container Runtime, RuntimeClass Handlers, Pinned Registries & Conmon Tuning Knowledge Pack

Original Apache-2.0 engineering runbook covering CRI-O drop-in config directories, cgroup v2/systemd alignment, mirrors/signature policy.json, and log/storage GC.

## Included Skills
- `dropin-configs-and-cgroup-v2-alignment` - CRI-O Drop-In Config Hygiene & Systemd Cgroup v2 Alignment
- `signature-policy-and-registry-mirrors` - Cryptographic policy.json Enforcement & Registry Mirrors
- `pids-limits-log-rotation-and-runtime-handlers` - Container Pids/Log Guardrails & Multi-Runtime Handlers

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5c8ab02c16906c182d3912620faac5734401cd17840fd84c6d6d54835e766663`)
- Verified `stateRoot`: `sha256-b6bb16af9b79f849fb1fe410f7ab93e4e57942dbcaf86069c42debf46902fe75`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/crio-kubernetes-oci-container-runtime-pack/build.mjs
node examples/crio-kubernetes-oci-container-runtime-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
