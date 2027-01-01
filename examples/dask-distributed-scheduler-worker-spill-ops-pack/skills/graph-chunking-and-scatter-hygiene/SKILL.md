---
name: graph-chunking-and-scatter-hygiene
description: Eliminate scheduler saturation caused by millions of tiny tasks or oversized inline literals.
---
# Optimal Chunk Sizing & client.scatter Best Practices

## Operational Guidance
- Target 100MB-500MB Dask DataFrame/Array chunks and keep task durations above ~100ms so scheduler overhead stays negligible.
- Never embed multi-megabyte Python objects inside delayed/submit arguments; call client.scatter(obj, broadcast=True) once and pass the resulting Future.
