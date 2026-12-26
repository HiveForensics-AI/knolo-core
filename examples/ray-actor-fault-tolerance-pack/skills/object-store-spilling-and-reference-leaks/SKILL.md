# Plasma Object Store Spilling & ObjectRef Leaks

## Preventing Object Store Exhaustion
Ray pins objects in shared-memory plasma store as long as any `ObjectRef` remains in scope in the driver or inside a serialized closure.
- Never accumulate unbounded lists of `ObjectRef` handles across long training or ETL loops; consume results incrementally with `ray.wait(refs, num_returns=batch_size)` and pop completed refs immediately.
- Configure external spilling paths (`object_spilling_config`) on dedicated local SSDs so spilling does not fill `/tmp` on small root volumes.
- Avoid calling `ray.get()` inside a tight loop over individual tasks (causes sequential head-of-line blocking); submit batches and retrieve results with `ray.wait()` or batched `ray.get()`.
