---
name: ebpf-core-btf-ringbuf
description: Building kernel-portable CO-RE programs with vmlinux.h, BPF_CORE_READ, and zero-copy BPF_MAP_TYPE_RINGBUF.
---

# eBPF CO-RE BTF Relocation & BPF RingBuffer Telemetry

## Portable Instrumentation
- Compile once with clang -g -O2 -target bpf against vmlinux.h and use BPF_CORE_READ() + bpf_core_field_exists() so libbpf relocates struct offsets across kernel versions without shipping kernel headers or LLVM onto production hosts.
- Prefer BPF_MAP_TYPE_RINGBUF over legacy perf event arrays for event streaming: ringbuf preserves cross-CPU ordering, avoids extra per-CPU memory duplication, and supports bpf_ringbuf_reserve/submit with drop counters.
