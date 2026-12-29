# Zip Bombs, Overlapping Entries, and Resource Caps

## Hazard

A tiny compressed ZIP or OOXML document can expand to gigabytes of output in memory or on disk, exhausting CPU, RAM, or disk quotas during ingestion. Crafted ZIP archives can also lie about `uncompressedSize` in the central directory or overlap multiple local file headers over the same compressed payload (non-flat zip bombs), causing naive pre-flight checks based purely on header metadata to pass before crashing the extractor.

## Checklist

1. Never trust central-directory or local-header `uncompressedSize` fields as a security boundary. Enforce limits against the actual byte stream emitted by the decompressor and abort immediately once any cap is crossed.
2. Enforce all five budgets simultaneously: per-entry uncompressed byte cap, cumulative archive uncompressed byte cap, per-entry compression ratio cap (for example `100:1`, with a small minimum baseline so tiny text headers do not false-positive), maximum entry count, and maximum nested-archive recursion depth (typically `<= 2` or disallow nesting entirely).
3. Prefer streaming extraction to disk or bounded chunk readers over buffering whole decompressed entries in memory with `readAll` / `Buffer.concat`.
4. Reject archives with duplicate entry names, inconsistent local-header vs central-directory metadata, or overlapping byte ranges inside the ZIP stream (a known non-flat bomb technique).
5. Apply wall-clock timeouts and isolate decompression of untrusted uploads in a worker process or OS cgroup/rlimit boundary so a stalled inflate stream cannot freeze the main request loop.
6. Count metadata overhead too: limit central-directory size, comment length, extra-field bytes, and filename length before allocating parser structures.
