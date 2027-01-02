# DeepSpeed ZeRO Stage 1-3, Activation Checkpointing & Universal Checkpoint Pack

An original Apache-2.0 Knowledge Pack for distributed training engineers configuring DeepSpeed ZeRO stages, BF16 loss scaling, communication overlap, and topology-agnostic Universal Checkpoints.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `ea4aaa498feffb6168edb0032136fdc3f90dacd76131e730ed51271948b6749b` |
| State   | `sha256-e3da51d2827987e99fa2bc07c3b33de8a6190f60e36b33d32f36602ed22845e9` |
| Bundle  | `sha256-97389aafc44396558d15dddadf79e7ca26ff5993a56265e0a72de7516a8ced81` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `zero-stage-selection-and-comm-overlap` | Practical rules & verification checklist |
| `bf16-grad-clipping-and-activation-checkpointing` | Practical rules & verification checklist |
| `universal-checkpoints-and-zero-to-fp32` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/deepspeed-zero-offload-checkpoint-pack/build.mjs
node examples/deepspeed-zero-offload-checkpoint-pack/verify.mjs
```
