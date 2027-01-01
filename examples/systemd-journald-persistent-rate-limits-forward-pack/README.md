# systemd-journald Persistent Storage, Rate-Limit Tuning, Forward-Secure Sealing & Export Pack

Original Apache-2.0 engineering runbook covering journald disk quotas, per-unit log rate limits, FSS cryptographic sealing, and systemd-journal-upload shipping.

## Included Skills
- `persistent-storage-and-vacuum-caps` - Persistent Journal Storage & Bounded Disk Quotas
- `per-unit-ratelimits-and-namespace-isolation` - Per-Service LogRateLimit & Journal Namespaces
- `fss-sealing-and-remote-upload` - Forward Secure Sealing (FSS) & Encrypted Remote Upload

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6409117898a849394de13087ab03293fc0bf76c6a4f810202387a058993a0630`)
- Verified `stateRoot`: `sha256-48d7956d122ec788a847cf6368d9b6bcb0560173f2eb304e2a3e2f1d9e657f21`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/systemd-journald-persistent-rate-limits-forward-pack/build.mjs
node examples/systemd-journald-persistent-rate-limits-forward-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
