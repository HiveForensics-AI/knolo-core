# Volcano Kubernetes Gang Scheduling, PodGroup MinAvailable & Fair-Share GPU Queues Knowledge Pack

Original Apache-2.0 engineering runbook covering Volcano vc-scheduler plugin ordering, gang-scheduling deadlock prevention, DRF queue weights, and NUMA/GPU binpack policies.

## Included Skills
- `gang-scheduling-and-podgroup-minavailable` - Volcano Gang Scheduling & All-or-Nothing Deadlock Prevention
- `drf-queues-and-reclaim-actions` - Dominant Resource Fairness (DRF) Queues & Reclaim Hygiene
- `binpack-vs-spread-and-node-affinity` - GPU Bin-Packing & Minimizing Multi-GPU Fragmentation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3cfc36bc5f5b4a488c20ed17415cdfe791de2017289beaa3ae356f18219e0bcf`)
- Verified `stateRoot`: `sha256-4dfc7fdc3aa36ae76bb736bb076d415bfac8bd6f2ae5b2af4a8deb9f1925a3d2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/volcano-gang-scheduling-ai-batch-pack/build.mjs
node examples/volcano-gang-scheduling-ai-batch-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
