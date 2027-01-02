# GPU CUDA/NCCL AllReduce, NVLink Topology & XID Fault Isolation Knowledge Pack

Original Apache-2.0 engineering runbook covering NCCL ring/tree collective tuning, InfiniBand/RoCE ECN congestion control, CUDA OOM fragmentation, and XID hardware fault triage.

## Included Skills
- `nccl-topology-and-collective-tuning` - NCCL AllReduce Topology, GPUDirect RDMA & Watchdog Timeouts
- `cuda-allocator-and-fragmentation` - CUDA Caching Allocator Expandable Segments & OOM Prevention
- `gpu-xid-ecc-and-node-cordon` - NVIDIA XID Error Triage, Row Remapping & Automated Node Drain

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 90c4fbe4904cab5f57d8abf13e6249169996bc1056310f942531fe976422e4f0`)
- Verified `stateRoot`: `sha256-f14504a0d63199c4819c210f0dbf34c3b18bd6ec153a26cbb5f704d7d63f7f6c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gpu-cuda-nccl-cluster-tuning-pack/build.mjs
node examples/gpu-cuda-nccl-cluster-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
