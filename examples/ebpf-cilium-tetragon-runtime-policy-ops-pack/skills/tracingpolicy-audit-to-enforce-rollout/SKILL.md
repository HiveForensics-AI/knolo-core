---
name: tracingpolicy-audit-to-enforce-rollout
description: Block container credential theft and unexpected execs synchronously inside the kernel.
---
# TracingPolicy Audit-First Rollout & Selective Sigkill Containment

## Operational Guidance
- Deploy Cilium Tetragon TracingPolicies initially without Sigkill actions to observe baseline process/file access telemetry in SIEM, then narrow matchArgs/matchBinaries before enabling in-kernel Sigkill enforcement.
- Scope policies via NamespacedTracingPolicy where possible so application-specific containment never impacts system DaemonSets.
