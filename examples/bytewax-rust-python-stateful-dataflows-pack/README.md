# Bytewax Rust-Powered Python Stateful Dataflows, Windowed Aggregations & Recovery Snapshots Knowledge Pack

Original Apache-2.0 engineering runbook covering Bytewax Timely Dataflow worker scaling, SQLite/disk recovery partitions, tumbling/session windows, and Kafka backpressure.

## Included Skills
- `stateful-keying-and-window-watermarks` - Balanced State Partitioning & Bounded Event-Time Watermarks
- `recovery-partitions-and-snapshot-intervals` - Crash-Safe State Recovery Partitions & Snapshot Intervals
- `worker-process-scaling-and-waxctl` - Multi-Process Scaling, GIL Avoidance & Sink Idempotency

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 096b1c5ab2de6478a6bab18b86832f64642adea51dffdc5a3adb312769e3d3b4`)
- Verified `stateRoot`: `sha256-a265a4769fe19b16fa81645ad23e4bdca3fbef349ed0b51860452ef9d9d5df1d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bytewax-rust-python-stateful-dataflows-pack/build.mjs
node examples/bytewax-rust-python-stateful-dataflows-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
