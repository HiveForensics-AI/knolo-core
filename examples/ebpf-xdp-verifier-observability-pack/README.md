# eBPF Verifier Bounds, CO-RE Portability & XDP Drop Safety Knowledge Pack

Apache-2.0 kernel systems pack for eBPF verifier-safe packet bounds checks, BTF CO-RE portability, ringbuf telemetry, and XDP rollback guards.

## Included Skills
- `ebpf-verifier-bounds-loops` - eBPF VerifierBoundsCheck, Packet Pointers & Bounded Loops
- `ebpf-core-btf-ringbuf` - eBPF CO-RE BTF Relocation & BPF RingBuffer Telemetry
- `ebpf-xdp-attach-rollback` - eBPF BPF Links, XDP Failsafe Rollback & Map Pinning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 65580001cac23c853bb842e30cecc45ec92b2ef78004c27f2d0b0c30a8a35b0f`)
- Verified `stateRoot`: `sha256-37e53a2a24daaa6ac9991103e9e55003140351b7efdc3161f767864dd3752c00`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ebpf-xdp-verifier-observability-pack/build.mjs
node examples/ebpf-xdp-verifier-observability-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
