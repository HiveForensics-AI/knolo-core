# JAX JIT Recompilation Hygiene & Persistent XLA Cache

## Operational Rules
- Bucket dynamic sequence lengths and batch sizes to fixed powers or multiples before entering `@jax.jit` functions so varying input shapes do not trigger repeated XLA recompilation stalls.
- Configure a persistent disk or object-store compilation cache (`jax.config.update("jax_compilation_cache_dir", ...)`) across restarts so multi-minute TPU/GPU graph builds are reused immediately.
- Mark small Python control-flow flags via `static_argnames` only when their cardinality is tiny; never pass data arrays or step counters as static arguments.
- Enable `jax.config.update("jax_explain_cache_misses", True)` during profiling to pinpoint unexpected tracing cache misses caused by unhashable pytree metadata or dtype drift.

## Verification Checklist
- Confirm steady-state training or inference steps log zero JIT cache misses after warmup.
- Verify persistent XLA cache hit rates exceed 95 percent across worker restarts.\n