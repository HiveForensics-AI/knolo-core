# Pulsar BookKeeper EnsembleWriteAckQuorum Rules

## Guaranteeing Zero Data Loss Across AZs
Pulsar stores topic ledgers across Apache BookKeeper bookies parameterized by Ensemble size (`E`), Write Quorum (`Qw`), and Ack Quorum (`Qa`) (`EnsembleWriteAckQuorum`).
- Always enforce `E >= Qw >= Qa >= 2` (classic production baseline: `E=3, Qw=3, Qa=2` across 3 rack/AZ fault domains) so a single bookie outage neither stalls writes nor loses acknowledged messages.
- Place BookKeeper **Journal** directories on dedicated low-latency NVMe drives isolated from **Ledger** storage disks so fsync write latency never contends with historical read/compaction I/O.
- Monitor `bookie_disk_usage` and configure `diskUsageThreshold` / `diskUsageWarnThreshold` so bookies enter read-only mode cleanly before hitting 100% disk full.\n