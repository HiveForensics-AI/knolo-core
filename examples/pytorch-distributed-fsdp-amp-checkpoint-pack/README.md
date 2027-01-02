# PyTorch FSDP Sharding, BF16 Mixed Precision & Distributed Checkpointing Knowledge Pack

Apache-2.0 ML systems pack for PyTorch FSDP wrapping/activation checkpointing, BF16 vs FP16 GradScaler rules, NCCL hang debugging, and atomic distributed checkpoints.

## Included Skills
- `pytorch-fsdp-wrapping-activation-ckpt` - PyTorch FsdpWrappingPolicy, Activation Checkpointing & Prefetching
- `pytorch-bf16-grad-clip-determinism` - PyTorch BF16 vs FP16 GradScaler, Distributed Grad Clipping & RNG Seeds
- `pytorch-dcp-nccl-timeouts` - PyTorch Distributed Checkpointing (DCP), Async Save & NCCL Watchdog

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4b81977a98322d7f4fdd6a414606a45d6836d1150f24dd55bb6437eca964516c`)
- Verified `stateRoot`: `sha256-831722cbd2c74076009c841b29877a7f9bece04271dcb37ac33beb8d8750e5ff`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pytorch-distributed-fsdp-amp-checkpoint-pack/build.mjs
node examples/pytorch-distributed-fsdp-amp-checkpoint-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
