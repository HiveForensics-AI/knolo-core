# Linux eBPF & XDP Operations, bpftool Auditing, Map Pinning, Verifier Limits & CO-RE Pack

Original Apache-2.0 engineering runbook covering eBPF CO-RE BTF portability, bpftool program/map inspection, XDP native vs generic modes, and ringbuf backpressure.

## Included Skills
- `co-re-btf-and-verifier-discipline` - eBPF CO-RE (BTF) Portability & Verifier-Safe Loops
- `xdp-native-mode-and-fail-safe-detach` - XDP Native Driver Mode, Link Pinning & Safe Detach
- `bpftool-auditing-and-resource-stats` - bpftool Live Auditing, Run-Time Stats & Map Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 60e8bc929bf04771672eb88795ae686828099e73cab0df8149956fe124ab8c44`)
- Verified `stateRoot`: `sha256-44b70b3c359b009743453eb182cb48d6d56d70c08e1282bbefc2b91efe6709b8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/linux-ebpf-bpftool-xdp-drop-observability-pack/build.mjs
node examples/linux-ebpf-bpftool-xdp-drop-observability-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
