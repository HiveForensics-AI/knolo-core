# Cilium Tetragon eBPF Runtime Enforcement, TracingPolicies & Process Ancestry Auditing Knowledge Pack

Original Apache-2.0 engineering runbook covering Tetragon TracingPolicy kernel hooks, inline Sigkill enforcement, sensitive file-access monitoring, and Kubernetes process ancestry.

## Included Skills
- `tracingpolicy-kprobe-and-lsm-hooks` - Kernel-Side Filtering in Tetragon TracingPolicies
- `inline-sigkill-and-override-enforcement` - Synchronous Inline Enforcement & Credential Guardrails
- `process-ancestry-and-siem-export` - Kubernetes Process Ancestry & Bounded Telemetry Export

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9a356978f28332f0863aa90a9a5c68f231ed53492c45e06d22cbd668ede7a87e`)
- Verified `stateRoot`: `sha256-09956ca09e503159cdd878f3ec53d9b731de43aee45f3c2b7b90cabdf0db105d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/tetragon-ebpf-runtime-enforcement-pack/build.mjs
node examples/tetragon-ebpf-runtime-enforcement-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
