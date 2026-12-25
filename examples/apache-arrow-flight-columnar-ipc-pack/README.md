# Apache Arrow Flight RPC, Zero-Copy IPC & Dictionary Batching Knowledge Pack

Original Apache-2.0 engineering runbook covering Apache Arrow Flight DoGet/DoExchange streaming, IPC alignment/buffer reuse, dictionary encoding stability, and memory pool bounds.

## Included Skills
- `arrow-flight-streaming-and-auth` - Arrow Flight Ticket Routing, Bearer Auth & Parallel Endpoints
- `zero-copy-ipc-alignment-and-dictionaries` - Arrow IPC 64-Byte Alignment, Dictionary Deltas & Buffer Ownership
- `flight-sql-backpressure-and-cancellation` - Flight SQL Prepared Statements, Backpressure & Cancellation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a116aa82fc03062ff5a4aed16ba60b570a3b9faeba969b820f7897f3bec3abbe`)
- Verified `stateRoot`: `sha256-31e8db36a7670318429078b1ec4118fc08c4cd0b6e61deb6a7cb266e2511b208`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-arrow-flight-columnar-ipc-pack/build.mjs
node examples/apache-arrow-flight-columnar-ipc-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
