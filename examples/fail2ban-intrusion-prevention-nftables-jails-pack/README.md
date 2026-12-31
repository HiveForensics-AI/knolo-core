# Fail2ban Intrusion Prevention, nftables/systemd-journald Backends, Custom Regex Filters & Recidive Jails Pack

Original Apache-2.0 engineering runbook covering Fail2ban jail.local overrides, systemd journald backend, nftables sets performance, and fail2ban-regex filter validation.

## Included Skills
- `jail-local-nftables-and-journald-backend` - jail.local Overrides, systemd-journald & nftables Set Blocking
- `regex-testing-and-proxy-real-ip-hygiene` - Anchored fail2ban-regex Verification & Safe ignoreip Policies
- `incremental-bantime-and-recidive-escalation` - Exponential Ban Escalation & Recidive Jail Protection

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2fffc6375575f0a35baf5169d1c861ccea0951aff1c5a285d3816e2a566b424a`)
- Verified `stateRoot`: `sha256-f152edbccabd27c2ccb43bc6107f7ac11e2a18d3d65bf2de01bd31f8f56f7231`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/fail2ban-intrusion-prevention-nftables-jails-pack/build.mjs
node examples/fail2ban-intrusion-prevention-nftables-jails-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
