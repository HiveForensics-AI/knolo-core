# Checkmk Distributed Infrastructure Monitoring, Microcore/Nagios Sites, Agent TLS Registration & WATO GitOps Pack

Original Apache-2.0 engineering runbook covering Checkmk OMD multi-site replication, TLS-registered cmk-agent-ctl encryption, rule-based thresholds, and omd backup/update hygiene.

## Included Skills
- `tls-agent-registration-and-least-privilege-plugins` - Mandatory Agent TLS Registration & Safe Plugin Hygiene
- `distributed-sites-and-rule-based-inheritance` - Distributed Site Scaling & Folder-Based Rule Governance
- `omd-backups-and-safe-site-version-upgrades` - OMD Site Backups & Cloned-Site Upgrade Verification

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2aaad0f14a3091a7d8644291844125c441ea446de237422b1fc0ee2d3be1965b`)
- Verified `stateRoot`: `sha256-6a201e8192442d5874c993ab6b91019bc3adb74ee48a11fc2f7c5b9e99b56e8d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/checkmk-distributed-monitoring-sites-bakery-pack/build.mjs
node examples/checkmk-distributed-monitoring-sites-bakery-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
