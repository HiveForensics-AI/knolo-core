# Semgrep Diff-Aware SAST Scanning, Custom Guardrail Rules & Triage Hygiene Knowledge Pack

Application security automation with Semgrep PR diff-aware CI gates, high-signal custom organizational guardrail rules, taint mode, and nosemgrep auditing.

## Included Skills
- `semgrep-diff-aware-ci-and-signal` - Diff-Aware PR Blocking (--baseline-commit), Curated Rulesets & Zero Alert Fatigue
- `semgrep-custom-guardrail-rules-and-tests` - Custom Guardrail Rules, Taint Mode & Mandatory ruleid:/ok: Unit Tests
- `semgrep-nosemgrep-governance-and-perf` - Auditing nosemgrep Suppressions, .semgrepignore Hygiene & Timeout Caps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 38b09aea866d95a507bcc4f55612028bbe23abb34e341f035193b0fb5a78c698`)
- Verified `stateRoot`: `sha256-4e9ebd041ddcfd7b5607308ebb650dd16a4d93d295f2fa92f3db394c93ac0fd0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/semgrep-sast-custom-rules-pack/build.mjs
node examples/semgrep-sast-custom-rules-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
