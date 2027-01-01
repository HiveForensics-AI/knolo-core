# CNCF Tetragon eBPF Kernel Enforcement, TracingPolicies & Sigkill Containment Pack

Original Apache-2.0 engineering runbook covering Cilium Tetragon TracingPolicies, process/file/network kprobes, audit-before-enforce rollouts, and JSON SIEM export.

## Included Skills
- `tracingpolicy-audit-to-enforce-rollout` - TracingPolicy Audit-First Rollout & Selective Sigkill Containment
- `event-filtering-and-export-rate-limits` - Kernel-Side Event Filtering & Export Rate-Limiting

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 98ab9ee56f1ee49fc365ada5457d7e4f202d15d64464681b7aa6051fe227c17e`)
- Verified `stateRoot`: `sha256-fd68875548c80f57c708483808b271f2a6ceb1e8b7e29831bfdc13f437e58ae0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ebpf-cilium-tetragon-runtime-policy-ops-pack/build.mjs
node examples/ebpf-cilium-tetragon-runtime-policy-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
