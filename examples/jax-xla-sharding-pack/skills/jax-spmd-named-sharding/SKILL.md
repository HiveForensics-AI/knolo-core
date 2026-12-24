# JAX GSPMD Device Meshes & Explicit NamedSharding

## Operational Rules
- Define explicit multi-axis `jax.sharding.Mesh` layouts (for example `('data', 'model')`) and pass `in_shardings` / `out_shardings` to `jax.jit` rather than relying on legacy `pmap` for modern multi-host scaling.
- Use `jax.lax.with_sharding_constraint` on critical intermediate activations (such as attention QKV and MLP hidden states) to guide XLA toward low-communication all-gather/reduce-scatter schedules.
- Pair activation checkpointing (`jax.checkpoint` / `remat`) with ZeRO/FSDP parameter sharding so peak HBM stays below 85 percent without triggering device OOM.
- Inspect `compiled.memory_analysis()` and `compiled.cost_analysis()` before launching multi-node runs to catch unintended full-tensor replications.

## Verification Checklist
- Verify `compiled.memory_analysis().temp_size_in_bytes` fits comfortably within per-accelerator HBM limits.
- Confirm communication-to-compute overlap in XProf traces shows minimal collective idle stalls.\n