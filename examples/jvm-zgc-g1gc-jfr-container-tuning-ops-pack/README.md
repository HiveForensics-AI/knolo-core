# JVM Java 21+ ZGC/G1GC Container Memory, JFR Profiling & Virtual Threads Pack

Original Apache-2.0 engineering runbook covering JVM MaxRAMPercentage container sizing, Generational ZGC vs G1GC, JFR continuous profiling, and virtual-thread pinning checks.

## Included Skills
- `container-ram-and-generational-zgc` - Container MaxRAMPercentage Sizing & Generational ZGC Tuning
- `jfr-continuous-profiling-and-virtual-threads` - Low-Overhead JFR Continuous Profiling & Virtual Thread Pinning Audits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c4e27ec2ef6e6abfc8876855bed01e0cc85d02f8c822e20b5550925b8a2632cc`)
- Verified `stateRoot`: `sha256-b1cf2855bc34f344b3f22dfca187b3d656ce5e983d5a1449efcbaf2f5acc6f02`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/jvm-zgc-g1gc-jfr-container-tuning-ops-pack/build.mjs
node examples/jvm-zgc-g1gc-jfr-container-tuning-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
