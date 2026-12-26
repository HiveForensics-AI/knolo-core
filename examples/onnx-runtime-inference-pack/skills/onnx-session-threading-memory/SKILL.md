# ONNX Runtime Session Thread Pools & Arena Memory Control

## Operational Rules
- Reuse a single immutable `InferenceSession` per model across concurrent requests rather than instantiating sessions per call, which triggers repeated graph loading and memory fragmentation.
- Tune `intra_op_num_threads` to physical cores per worker and set `inter_op_num_threads = 1` with `ORT_SEQUENTIAL` execution mode for most single-branch models to prevent thread oversubscription.
- Cap memory arena growth with `arena_extend_strategy = 'kSameAsRequested'` and `enable_mem_pattern` tuned for variable-shape NLP workloads so one unusually long sequence does not permanently double worker RSS.
- Enforce strict request input shape and batch-size bounds before invoking `session.run()` to avoid GPU OOM crashes from adversarial payloads.

## Verification Checklist
- Load-test concurrent workers and verify CPU context-switch overhead stays low with stable RSS over 1 hour.
- Confirm oversized or malformed tensor inputs are rejected before reaching `session.run()`.\n