---
name: namespaces-segments-and-client-evaluation
description: Partition teams/environments into Flipt Namespaces and evaluate flags locally with Flipt Client SDKs.
---
# Namespace Isolation & Local Client-Side SDK Evaluation

## Operational Guidance
- Separate staging, production, and distinct product domains into isolated Flipt Namespaces so segment edits or kill-switches in one domain never affect unrelated services.
- Use Flipt Client-Side Evaluation SDKs (polling or streaming snapshots locally in Rust/Wasm core) on high-QPS APIs so applications keep evaluating cached flags cleanly even if Flipt servers restart.
