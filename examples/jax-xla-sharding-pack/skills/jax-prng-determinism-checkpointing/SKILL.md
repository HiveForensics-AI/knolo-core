# JAX Explicit PRNG Key Splitting & Orbax Checkpointing

## Operational Rules
- Never reuse the same `jax.random.key` across dropout layers, data augmentations, or training steps; always derive child keys with `jax.random.split` or `jax.random.fold_in(base_key, step)`.
- Use `jax.random.key()` typed PRNG arrays instead of legacy `PRNGKey()` uint32 pairs so sharding and static type checks remain explicit.
- Persist distributed model weights asynchronously with Orbax (`AsyncCheckpointer`) in OCDBT format so host-to-storage writes overlap with training steps without blocking device execution.
- Pin `jax_default_matmul_precision` explicitly (for example `bfloat16` or `tensorfloat32`) so numerical accuracy does not shift silently across GPU generations.

## Verification Checklist
- Assert deterministic reproducibility on a fixed seed across two consecutive short runs.
- Test restoring an Orbax checkpoint onto a different device mesh topology before long training jobs.\n