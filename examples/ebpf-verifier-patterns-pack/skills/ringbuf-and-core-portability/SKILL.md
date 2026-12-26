# BPF Ring Buffer and CO-RE Portability

Modern production eBPF observability and security agents rely on BPF ring buffers and Compile Once - Run Everywhere (CO-RE) to avoid per-kernel header compilation.

## `BPF_MAP_TYPE_RINGBUF` over `PERF_EVENT_ARRAY`

- On Linux 5.8+, prefer `BPF_MAP_TYPE_RINGBUF`: it shares a single memory buffer across CPUs (eliminating per-CPU memory waste), preserves cross-CPU event ordering, and supports zero-copy reservation via `bpf_ringbuf_reserve` + `bpf_ringbuf_submit` / `bpf_ringbuf_discard`.
- Always check the return pointer of `bpf_ringbuf_reserve` for `NULL` (backpressure when user space falls behind) and ensure every code path after a non-null reservation calls EITHER `bpf_ringbuf_submit` OR `bpf_ringbuf_discard` -- leaking a reserved record fails verification immediately (`Unreleased reference`).

## CO-RE (`vmlinux.h`) and defensive kernel reads

- Use `BPF_CORE_READ(task, nsproxy, uts_ns, name.nodename)` instead of direct struct dereferences in kprobes/tracepoints so libbpf relocates field offsets against the target kernel's `/sys/kernel/btf/vmlinux`.
- Guard kernel-version-dependent fields with `bpf_core_field_exists(...)` and never dereference user-space pointers directly; copy from user memory strictly via `bpf_probe_read_user` / `bpf_probe_read_user_str`.
