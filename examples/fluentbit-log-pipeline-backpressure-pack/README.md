# Fluent Bit Mem_Buf_Limit, Filesystem Buffering & Multi-Line Parser Tuning Knowledge Pack

Reliable log shipping patterns for Fluent Bit backpressure bounds, hybrid filesystem chunks, multiline stack-trace parsers, and Kubernetes metadata caching.

## Included Skills
- `fluentbit-backpressure-and-filesystem-buffers` - Mem_Buf_Limit, Hybrid Filesystem Buffering & OOM Prevention
- `fluentbit-multiline-parsers-and-json-decoding` - Built-in Multiline Parsers, CRI Decoding & Regex CPU Safety
- `fluentbit-kubernetes-filter-and-metrics` - Kubernetes Filter API Protection, Kubelet Cache & Pipeline Metrics

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 52579304cc6fc91ca3c98fcaca5dad5063da07a31153845fe55cb15e6099888b`)
- Verified `stateRoot`: `sha256-d3bbdd9c2a5c3db5f1b336fb11c12081298f068bf6c7058821092dd959f96536`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/fluentbit-log-pipeline-backpressure-pack/build.mjs
node examples/fluentbit-log-pipeline-backpressure-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
