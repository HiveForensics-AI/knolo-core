# CNCF Falco Modern eBPF Runtime Security, Custom Rules & Sidekick Alerting Pack

Original Apache-2.0 engineering runbook covering Falco modern_ebpf driver, noise-free rule overrides, Falcosidekick routing, and syscall drop monitoring.

## Included Skills
- `modern-ebpf-driver-and-drop-monitoring` - Modern CO-RE eBPF Driver & Syscall Ring-Buffer Sizing
- `rule-tuning-and-falcosidekick-routing` - Low-Noise Rule Overrides & Falcosidekick Incident Routing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 735f2a83ec1fcaed794391eeaa7bc547290513762d7a4a3d83b7f5be45b41643`)
- Verified `stateRoot`: `sha256-b4dc96109e232852a84ba70d5f97e9825fb93527c452a09996433c3562d9ad7f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/falco-ebpf-runtime-threat-detection-ops-pack/build.mjs
node examples/falco-ebpf-runtime-threat-detection-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
