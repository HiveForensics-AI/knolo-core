# Zeek Network Security Monitoring Cluster, Structured Conn/DNS/TLS Logs & AF_PACKET Workers Knowledge Pack

Original Apache-2.0 engineering runbook covering Zeek manager/proxy/logger/worker cluster sizing, JSON log streaming to ClickHouse/SIEM, and safe Zeek script packages.

## Included Skills
- `cluster-role-separation-and-af-packet` - Zeek Cluster Role Separation & Dedicated Logger Processes
- `json-streaming-and-log-volume-control` - Structured JSON Telemetry & High-Volume Log Cost Hygiene
- `zkg-package-pinning-and-script-safety` - Pinned zkg Packages & Safe Custom Analyzer Rollouts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7bf0f0e04f0ef3aa5dc001d35565bccae15357ab646c7dde1ca2565b21b69344`)
- Verified `stateRoot`: `sha256-195f7611b72e4409fa858c2aff91f5fb1e4ba1d9d65d6adb85f0229d9640099e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/zeek-network-security-telemetry-cluster-pack/build.mjs
node examples/zeek-network-security-telemetry-cluster-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
