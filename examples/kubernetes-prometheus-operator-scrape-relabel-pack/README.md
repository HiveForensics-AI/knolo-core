# Prometheus Operator & kube-prometheus-stack, ServiceMonitor Hygiene, Relabeling & TSDB Pack

Original Apache-2.0 engineering runbook covering Prometheus Operator ServiceMonitor/PodMonitor cardinality guardrails, Alertmanager inhibit routes, and remote_write tuning.

## Included Skills
- `cardinality-relabel-and-sample-limits` - metricRelabelings Drop Rules & Per-Target sampleLimit
- `alertmanager-routing-and-inhibition` - AlertmanagerConfig Routing, Grouping & Inhibition Rules
- `wal-compression-and-remote-write-queues` - WAL Compression, PV Sizing & Remote-Write Queue Tuning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 465629b1676dfaa8365e7ffcd537e21f34c34b577b6e58b0b45af879155817a3`)
- Verified `stateRoot`: `sha256-a3ad2f93eaf2f4a3393fa211e4bae21993b49c1fddb8fa01996da42f6d99beeb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubernetes-prometheus-operator-scrape-relabel-pack/build.mjs
node examples/kubernetes-prometheus-operator-scrape-relabel-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
