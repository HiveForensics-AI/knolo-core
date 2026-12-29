# Rust Async / Tokio Reliability Pack

An original Apache-2.0 Knowledge Image for AI coding and review agents working
with async Rust and Tokio services. It covers five high-impact production
hazards:

| Skill | What it covers |
| --- | --- |
| `cancel-safety` | `tokio::select!` cancellation hazards, `read_exact`/`write_all`, caller-owned buffers |
| `locks-across-await` | `std::sync::Mutex` vs `tokio::sync::Mutex`, lock ordering, `clippy::await_holding_lock` |
| `backpressure-and-channels` | Bounded `mpsc` sizing, `try_send` shedding, `Semaphore` concurrency caps |
| `blocking-and-cpu-isolation` | Keeping sync I/O and CPU loops off runtime workers with `spawn_blocking` |
| `graceful-shutdown` | `CancellationToken`, `TaskTracker`/`JoinSet`, bounded drain deadlines |

All notes were written from scratch under Apache-2.0 with zero secrets, zero
emails, zero private paths, and zero hosted dependencies.

## Pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `4efc553adcd701dad45b22d1cc181b42f8481d40e4f2ed45e055f10a2f4c6ac0` |
| State | `sha256-c985149185dedfb468d644c0a40c933efbc44da45003527f49b561e1ea4da184` |
| Bytes | 10,168 |
| Chunks | 5 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json`,
`verification/publish-report.json`, and `verification/search.receipt.json`.

## Rebuild and verify locally

```bash
npm run build --workspace @knolo/core
node examples/rust-async-reliability-pack/build.mjs
node examples/rust-async-reliability-pack/verify.mjs
```

## Verification output

```json
{
  "verify": {
    "ok": true,
    "version": "knolo-receipt-bundle-v1",
    "type": "openclaw-knolo-query-v1",
    "receiptId": "qr_0a1b2c3d4e5f60718293a4b5",
    "byteSha256": "4efc553adcd701dad45b22d1cc181b42f8481d40e4f2ed45e055f10a2f4c6ac0",
    "stateRoot": "sha256-c985149185dedfb468d644c0a40c933efbc44da45003527f49b561e1ea4da184",
    "principal": "box:reader",
    "redactedCaller": true,
    "integrity": "record-and-replay",
    "decision": "allow"
  },
  "tamperRejected": true
}
```
