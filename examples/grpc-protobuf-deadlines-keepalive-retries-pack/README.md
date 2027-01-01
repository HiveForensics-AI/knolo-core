# gRPC & Protobuf Deadline Propagation, L7 Load Balancing, Keepalive & Schema Evolution Pack

Original Apache-2.0 engineering runbook covering gRPC mandatory deadlines, HTTP/2 L7 balancing, keepalive ping alignment, and buf breaking schema checks.

## Included Skills
- `deadline-propagation-and-l7-balancing` - Mandatory Deadline Propagation & HTTP/2 L7 Load Balancing
- `protobuf-evolution-and-keepalive-sync` - Buf Schema Breaking Checks & Keepalive Ping Alignment

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ea27d89ed104f094554ce0ac0245803665026791ef9d97a7b4bbd1680f997965`)
- Verified `stateRoot`: `sha256-e1c3504742b20995d7b3f489802acd25707e35463f12cb3acd6717a22ec22cf3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/grpc-protobuf-deadlines-keepalive-retries-pack/build.mjs
node examples/grpc-protobuf-deadlines-keepalive-retries-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
