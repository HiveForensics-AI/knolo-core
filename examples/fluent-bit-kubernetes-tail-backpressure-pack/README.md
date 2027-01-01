# CNCF Fluent Bit Kubernetes Tail Input, Mem_Buf_Limit & Lua/Parser Tuning Pack

Original Apache-2.0 engineering runbook covering Fluent Bit filesystem chunk storage, Mem_Buf_Limit backpressure, CRI multiline parsers, and kube-apiserver cache tuning.

## Included Skills
- `storage-chunks-and-mem-buf-limits` - Filesystem Buffering, Mem_Buf_Limit & Backpressure Safety
- `cri-multiline-and-k8s-filter-tuning` - CRI Multiline Stack Traces & Kubernetes Metadata Caching

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d3099d63d935025c729a35f5d9ad3a8ae2cc6a5f2e2859817a1ee5175ed6ebca`)
- Verified `stateRoot`: `sha256-2b7e7547f5364213627f751f440fbd6d1ca908ed6658c0a46008942980c4b4ad`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/fluent-bit-kubernetes-tail-backpressure-pack/build.mjs
node examples/fluent-bit-kubernetes-tail-backpressure-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
