# CNCF KAITO Kubernetes AI Toolchain Operator, Automated GPU Node Provisioning & Preset LLM Workspaces Knowledge Pack

Original Apache-2.0 engineering runbook covering KAITO Workspace CRDs, Karpenter/NAP GPU node auto-provisioning, preset vLLM tuning, and LoRA adapter lifecycles.

## Included Skills
- `workspace-gpu-provisioning-and-instance-types` - KAITO Workspace GPU Sizing & Automated Node Provisioning
- `preset-inference-configs-and-lora-adapters` - Pinned Preset Inference Configs & OCI LoRA Adapter Governance
- `ragengine-and-cost-guardrails` - Endpoint Access Hardening & GPU Utilization Cost Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5023c5c5154ec7cead598b1ca458a53e2c0d90ee4d432b2e4dbe61eee02b6006`)
- Verified `stateRoot`: `sha256-a50a59b3f1a55e2848c1e6fbdbf7ed0b5104210065b6607872d2bd4d797d8fc5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kaito-kubernetes-ai-gpu-provisioning-pack/build.mjs
node examples/kaito-kubernetes-ai-gpu-provisioning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
