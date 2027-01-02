# Qdrant HNSW, Quantization & Payload Index Pack

An original Apache-2.0 Knowledge Pack for retrieval engineers optimizing Qdrant HNSW filterability, scalar/binary quantization with rescoring, on-disk memmap segments, and multi-tenant payload indexes.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `fe2a69f1a8eb96276ad6f648e9b79be57fb08c60ab2fd658d74ab3fc0069d303` |
| State   | `sha256-dbd98e93ad571392db8e1866132ce76583bc3367b9c9ce6a569e0dee0f476714` |
| Bundle  | `sha256-5d1be838bc26be7d6f134d9ee48a2a51dc3992d94850bdb6a928dde1971a5557` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `tenant-payload-indexes-and-filter-graph` | Practical rules & verification checklist |
| `scalar-and-binary-quantization-rescoring` | Practical rules & verification checklist |
| `write-ordering-snapshots-and-wal` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/qdrant-hnsw-quantization-payload-pack/build.mjs
node examples/qdrant-hnsw-quantization-payload-pack/verify.mjs
```
