# Go Production Runtime GOMEMLIMIT, GOMAXPROCS, Race Detector & Continuous pprof Pack

Original Apache-2.0 engineering runbook covering Go container-aware GOMEMLIMIT/GOMAXPROCS, -race CI testing, graceful HTTP shutdown, and safe pprof exposure.

## Included Skills
- `gomemlimit-and-container-cpu-quotas` - Container-Aware GOMEMLIMIT & CPU Quota Alignment
- `race-detector-and-pprof-safety` - Mandatory -race CI Testing & Internal-Only pprof Diagnostics

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c062a287600ef55ecfd55b9def9f80739f532a9c6077d955e880553945b512e3`)
- Verified `stateRoot`: `sha256-5086488237c6af189ec9b34f3387cda4d8ce51f446676cafaa65886f202259f3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/golang-pprof-race-detector-gomemlimit-ops-pack/build.mjs
node examples/golang-pprof-race-detector-gomemlimit-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
