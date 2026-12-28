# Vector (vector.dev) VRL Transformations, Disk Buffers & End-to-End Acknowledgements Knowledge Pack

High-performance telemetry pipeline engineering for Vector VRL parsing, bounded disk buffers, end-to-end acknowledgements, and unit-tested transforms.

## Included Skills
- `vector-vrl-safe-parsing-and-tests` - Compile-Time Safe VRL Transforms, Fallible Error Handling & vector test CI
- `vector-disk-buffers-and-e2e-acks` - Hybrid Disk Buffers (type=disk), End-to-End Acknowledgements & Backpressure Modes
- `vector-pii-redaction-and-internal-metrics` - Edge PII Redaction in VRL, Cardinality Filtering & vector_component_discarded Alerts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e3b8211d1c287ad301e7166c6b4811796fb393ef825e2f26bc73962efe4550ff`)
- Verified `stateRoot`: `sha256-7a20b2d4ddcc602fff671ed93daa36eab84460c1294d15f31c471090c80adfa4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vector-dev-vrl-log-routing-pack/build.mjs
node examples/vector-dev-vrl-log-routing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
