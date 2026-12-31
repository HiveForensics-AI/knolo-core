# OWASP ModSecurity v3 (libmodsecurity) & Core Rule Set, Anomaly Scoring, Audit Logging & False-Positive Tuning Pack

Original Apache-2.0 engineering runbook covering ModSecurity v3 DetectionOnly staged rollouts, OWASP CRS anomaly scoring thresholds, JSON/XML body limits, and surgical rule exclusions.

## Included Skills
- `detection-only-rollout-and-anomaly-thresholds` - Staged DetectionOnly Rollout & Anomaly Score Calibration
- `surgical-rule-exclusions-before-and-after-crs` - Surgical Pre-CRS & Post-CRS Exclusion Hygiene
- `structured-json-audit-logs-and-pcre-limits` - JSON Audit Logging, PII Redaction & PCRE ReDoS Limits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 789eaeaf3cb594a2eb3bedc47c76f5f6dc33f06650580dac08201e048f695e01`)
- Verified `stateRoot`: `sha256-64057de503cbb9016ad6900b2d7f0c77dcca158a9797e408e7a625dcdfa9ad8f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/modsecurity-v3-owasp-crs-waf-tuning-pack/build.mjs
node examples/modsecurity-v3-owasp-crs-waf-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
