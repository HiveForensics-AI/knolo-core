# SafeTensors Zero-Pickle Weight Security, Hub Revision Pinning & Sharded Checkpoints Knowledge Pack

Secure ML model artifact operations covering SafeTensors zero-code-execution loading, commit-SHA Hub pinning, sharded mmap checkpoints, and offline air-gapped caches.

## Included Skills
- `safetensors-zero-pickle-and-trust-remote-code` - Enforcing use_safetensors=True, Banning Pickle .bin & Auditing trust_remote_code
- `safetensors-sharding-mmap-and-dtype` - Sharded 5 GB Checkpoints, Zero-Copy mmap Loading & Explicit torch_dtype
- `hf-hub-offline-caching-and-eval-repro` - HF_HUB_OFFLINE Air-Gapped Serving, Pre-Baked Caches & Pinned Eval Harnesses

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0303f41f96d05e810b5631b242c286b46766f02448f985d8ba609151432058d0`)
- Verified `stateRoot`: `sha256-d0fac3840fdd16ed9e28f5cb7ede0307f57764403a641b157c489c26916ca948`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/huggingface-safetensors-sharding-eval-pack/build.mjs
node examples/huggingface-safetensors-sharding-eval-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
