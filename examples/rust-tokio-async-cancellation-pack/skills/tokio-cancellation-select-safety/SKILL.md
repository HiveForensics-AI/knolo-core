---
name: tokio-cancellation-select-safety
description: Avoiding lost messages and torn buffers across tokio::select! branches by preserving CancellationSafety.
---

# Tokio select! CancellationSafety & Drop-Safe Future State

## CancellationSafety Contracts
- In tokio::select!, losing branches are dropped at their last .await point; only place futures documented for CancellationSafety (such as Receiver::recv, AsyncReadExt::read_buf with an external BytesMut, or CancellationToken::cancelled) directly inside loop select! arms.
- Never put AsyncReadExt::read_exact or multi-step transactional writes directly in a repeated select! branch without pinning the future outside the loop, or partial bytes will be silently discarded on cancellation.
