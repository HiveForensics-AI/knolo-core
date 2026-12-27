# Apache Beam & Cloud Dataflow Watermarks, Allowed Lateness & Hot-Key Combining Knowledge Pack

Stream and batch pipeline engineering for Apache Beam event-time windowing, late-data triggers, combiner lifting, and Cloud Dataflow Streaming Engine tuning.

## Included Skills
- `beam-watermarks-lateness-and-triggers` - Event-Time Windows, Allowed Lateness Bounds & Accumulation Modes
- `beam-combine-lifting-and-hot-keys` - Combine.perKey Over GroupByKey, Hot-Key Fanout & Fusion Breaking
- `dataflow-streaming-engine-and-drains` - Streaming Engine, Update Compatibility & Graceful Drain vs Cancel

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 47c5fabee9739827eb28dcfd115e3f15193381f665521661cc41e22f81a296e4`)
- Verified `stateRoot`: `sha256-748ffd4a6ff37d4b860910e6a37b8dfb7b56b15d608f1efaef99ec6e3f93df51`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-beam-dataflow-windowing-pack/build.mjs
node examples/apache-beam-dataflow-windowing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
