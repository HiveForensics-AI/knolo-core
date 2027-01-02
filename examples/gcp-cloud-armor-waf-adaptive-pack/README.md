# Google Cloud Armor Adaptive Protection, Preview Mode Rollouts & Rate-Limit Bans Knowledge Pack

GCP edge security engineering for Cloud Armor preconfigured WAF tuning, Preview-mode validation, Adaptive Protection ML DDoS defense, and rate-based bans.

## Included Skills
- `cloud-armor-preview-mode-and-sensitivity` - Preview-Mode Rollouts, OWASP Sensitivity Levels & Narrow Rule Exclusions
- `cloud-armor-rate-limiting-and-adaptive` - Throttle vs Rate-Based Ban Actions, Enforce-On-Key Choices & Adaptive Protection
- `cloud-armor-cel-expressions-and-origin-lock` - Clean CEL Rule Expressions, Priority Spacing & Private GKE/Cloud Run Origins

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b5d82ead3bf8fe39fcce03b6d383f821ac3070014b62b463538242813d265e1d`)
- Verified `stateRoot`: `sha256-96c1120484e496f66f713f266b3786a2ec00b0afc5cc1e6d466b00d0d68c6b66`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gcp-cloud-armor-waf-adaptive-pack/build.mjs
node examples/gcp-cloud-armor-waf-adaptive-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
