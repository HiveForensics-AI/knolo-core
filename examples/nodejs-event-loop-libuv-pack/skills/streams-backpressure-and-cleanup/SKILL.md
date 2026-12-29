# Stream Backpressure and Leak-Free Cleanup

Ignoring backpressure when piping a fast disk/network producer into a slow consumer buffers gigabytes in Node.js heap until V8 hits `FATAL ERROR: Reached heap limit`.

## Mandatory streaming rules

- ALWAYS prefer `stream/promises.pipeline(readable, transform, writable, { signal })` over manual `.pipe()`: `pipeline()` automatically propagates errors, enforces `highWaterMark` backpressure, destroys every stage on early client abort, and prevents leaked file descriptors.
- When writing manually to a `Writable` stream, check the boolean return value of `writable.write(chunk)`: if it returns `false`, pause production and wait for the `'drain'` event before writing again.
- Attach `AbortController` / `AbortSignal.timeout(ms)` to outbound `fetch()`, timers, and pipelines so abandoned HTTP requests stop burning CPU and sockets immediately.
