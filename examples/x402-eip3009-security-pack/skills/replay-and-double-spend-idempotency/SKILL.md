---
name: replay-and-double-spend-idempotency
description: Block transaction-hash replay, concurrent race redemptions, and L2 reorg double-spends while preserving safe client retries.
---

# Replay Prevention, Atomic Reservation, and Idempotent Retries

## Atomic Compare-and-Set Reservation on `(chainId, txHash, logIndex)`

Endpoints that accept a transaction hash (`?tx=` or `X-PAYMENT`) without
persisting consumed settlement identifiers allow one payment to unlock infinite
requests. Reserve `(chainId, txHash)`—or `(chainId, authorizer, nonce)` for
gasless EIP-3009 flows—using a single atomic compare-and-set write (`SET NX` or
unique primary-key insert) _before_ executing expensive downstream work or
returning paid data.

## Distinguish Malicious Replay From Network-Drop Idempotent Retry

Bind each client request to a deterministic request digest (`method + path +
sha256(body) + idempotencyKey`). If the same `(chainId, txHash)` arrives while
the original request failed mid-flight or timed out on egress, replay the
cached response only when the request digest matches; reject with HTTP `409` or
a fresh `402` challenge when the request payload differs.

## Enforce Chain Finality Floors Scaled to Settlement Value

For micro-payments under a configured risk floor, L2 sequencer inclusion
(`receipt.blockNumber !== null`) may suffice, whereas higher-value transfers or
irreversible external mutations must wait for required block confirmations or
L1 batch settlement to prevent shallow reorganization double-spends.
