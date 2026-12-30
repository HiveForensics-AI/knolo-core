# Kubeflow Pipelines v2 Component Caching, Multi-Tenant Profiles & Artifact Lineage Knowledge Pack

Original Apache-2.0 engineering runbook covering KFP v2 typed Input/Output artifacts, deterministic cache control, Kubeflow Profile namespace RBAC, and Argo cleanup TTLs.

## Included Skills
- `v2-typed-artifacts-and-cache-control` - KFP v2 Typed Artifacts & Safe Step Memoization
- `profile-namespace-isolation-and-poddefaults` - Multi-Tenant Kubeflow Profiles & PodDefault Secret Hygiene
- `workflow-ttl-and-retry-guardrails` - Argo PodGC Cleanup & GPU Step Resource Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: aa1a28beb9ab524a6cefa18072ccb58c40c8a793a1d3fa2114f23460f1b556b2`)
- Verified `stateRoot`: `sha256-e0b75e08ae9e9b1cc1cf65376b92bdfecbab99f4ab3f43cde8811e9edd7c4b55`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubeflow-pipelines-v2-artifact-caching-pack/build.mjs
node examples/kubeflow-pipelines-v2-artifact-caching-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
