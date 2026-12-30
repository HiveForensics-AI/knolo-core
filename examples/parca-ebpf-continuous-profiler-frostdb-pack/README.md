# Parca eBPF Continuous Profiling, FrostDB Columnar Storage & Debuginfo Symbolization Knowledge Pack

Original Apache-2.0 engineering runbook covering Parca Agent DWARF/frame-pointer unwinding, debuginfod/CI symbol uploads, and FrostDB Parquet object storage.

## Included Skills
- `parca-agent-unwinding-and-frequency` - Parca Agent Unwinding Reliability & Low-Overhead Sampling
- `debuginfo-upload-and-symbolization` - Stripped Production Binaries & CI Debuginfo Symbolization
- `frostdb-memory-and-s3-compaction` - FrostDB Memory Guardrails & Object-Storage Persistence

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f544810b716b603d682cc14360a1eca69f3840a9c6dc783d88ffa41313e76970`)
- Verified `stateRoot`: `sha256-d23b1ae16f678740af744c0fa803de3fa45709d56c879d0072f42625811c6871`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/parca-ebpf-continuous-profiler-frostdb-pack/build.mjs
node examples/parca-ebpf-continuous-profiler-frostdb-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
