# SGLang RadixAttention, Zero-Overhead Scheduler & Structured Decoding Pack

An original Apache-2.0 Knowledge Pack for LLM serving agents optimizing SGLang RadixCache prefix reuse, mem-fraction-static tuning, cache-aware routing, and compressed FSM JSON decoding.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `aef17886b1de58b397ff4c8ff64ad125a7e132909b0b4780052d9706fdc66972` |
| State   | `sha256-73adb6498ed29ec9ef1bc02ad5e23376cca53613696a683584185761bc2bd64b` |
| Bundle  | `sha256-e35169bad64bdc5211fb3d374cecb933254f7f836114039004eabd0e8eb54c53` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `radix-cache-and-prefix-layout` | Practical rules & verification checklist |
| `memory-fraction-and-schedule-policy` | Practical rules & verification checklist |
| `compressed-fsm-and-dp-attention` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/sglang-radix-attention-serving-pack/build.mjs
node examples/sglang-radix-attention-serving-pack/verify.mjs
```
