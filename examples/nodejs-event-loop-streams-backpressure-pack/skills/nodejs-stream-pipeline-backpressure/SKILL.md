---
name: nodejs-stream-pipeline-backpressure
description: Replacing leak-prone .pipe() chains with stream/promises pipeline() for automatic backpressure and FD cleanup.
---

# Node.js StreamPipelineBackpressure, Async Iterators & Error Cleanup

## Leak-Free Streaming
- Always compose streams with `await pipeline(src, transform, dst)` (`node:stream/promises`) for StreamPipelineBackpressure: raw `.pipe()` does not forward errors or destroy upstream file descriptors when a downstream writable fails.
- When manually writing to a `Writable`, check the boolean return value of `writable.write(chunk)` and await `once(writable, 'drain')` when `false` so memory does not balloon under slow consumers.
