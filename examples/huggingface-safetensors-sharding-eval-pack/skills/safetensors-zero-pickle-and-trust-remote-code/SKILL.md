---
name: safetensors-zero-pickle-and-trust-remote-code
description: Eliminate arbitrary code execution from untrusted ML checkpoints by requiring SafeTensors format and banning unpinned trust_remote_code=True.
---
# SafeTensors Security & Zero-Pickle Loading

## Supply-Chain Guardrails
- Always pass `use_safetensors=True` when loading Hugging Face models (`safetensors` cannot execute arbitrary Python code, whereas legacy PyTorch `.bin`/`.pt` files use `pickle` and can execute malicious payloads on `torch.load`).
- Never pass `trust_remote_code=True` on unpinned `main` branches in production—only allow custom modeling code after reviewing the exact Python files and pinning an immutable 40-character Git `revision="<commit_sha>"`.
- Verify checkpoint integrity (`sha256` / LFS pointers) and mirror approved weights into an internal S3/GCS or Harbor/Artifactory artifact store.
