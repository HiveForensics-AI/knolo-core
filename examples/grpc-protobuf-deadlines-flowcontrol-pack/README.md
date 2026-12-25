# gRPC Deadlines, Protobuf Wire Evolution & HTTP/2 Flow Control Knowledge Pack

Apache-2.0 RPC systems pack for gRPC deadline propagation, backward-compatible Protobuf schema evolution, HTTP/2 keepalive/BDP tuning, and idempotent retry policies.

## Included Skills
- `grpc-deadlines-cancellation` - gRPC DeadlinePropagation, Context Cancellation & Retry Safety
- `protobuf-wire-compatibility` - Protobuf Field Number Reservation, Unknown Fields & Wire Safety
- `grpc-http2-keepalive-lb` - gRPC HTTP/2 Keepalive, Client-Side Load Balancing & Message Size Caps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f3d76afe2035c8acad3e46e086e9a9c74bd3681a61f5129ff9d4102e7b8a0394`)
- Verified `stateRoot`: `sha256-f845151abb32bc5ef6bdaa2eadbb56246f988e2631e24397a887e0b0adf49a27`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/grpc-protobuf-deadlines-flowcontrol-pack/build.mjs
node examples/grpc-protobuf-deadlines-flowcontrol-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
