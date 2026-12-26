---
name: ruby-yjit-memory-and-jemalloc
description: Capture Ruby YJIT speedups safely inside containers by sizing --yjit-exec-mem-size, enabling jemalloc, and tracking YJIT runtime stats.
---
# Ruby YJIT & Allocator Memory Hygiene

## Runtime Memory
- Enable `yjit` (`RUBY_YJIT_ENABLE=1`) with an explicit `--yjit-exec-mem-size` cap (e.g. `48`–`64` MB per Puma worker) factored into container memory limits so JIT code pages do not trigger OOMKills.
- Link Ruby or preload `libjemalloc` (`LD_PRELOAD=/usr/lib/.../libjemalloc.so.2`, `MALLOC_CONF=dirty_decay_ms:1000,narenas:2`) to eliminate glibc arena memory bloat in multithreaded Puma processes.
- Inspect `RubyVM::YJIT.runtime_stats` (`ratio_in_yjit`, `code_region_size`) and `gvl-tracing` / `gvltools` to confirm CPU-bound bottlenecks are actually mitigated.
