---
name: co-re-btf-and-verifier-discipline
description: Ship single-binary eBPF probes across Linux kernel versions without on-host Clang toolchains.
---
# eBPF CO-RE (BTF) Portability & Verifier-Safe Loops

## Operational Guidance
- Compile eBPF programs with -g -O2 against vmlinux.h using CO-RE relocations (BPF_CORE_READ) and verify target hosts expose /sys/kernel/btf/vmlinux.
- Keep loops bounded with bpf_loop or small compile-time constants and prefer BPF_MAP_TYPE_RINGBUF over legacy perf event arrays for ordered zero-copy user-space reads.
