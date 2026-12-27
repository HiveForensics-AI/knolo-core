---
name: semgrep-diff-aware-ci-and-signal
description: Roll out Semgrep SAST across large repositories without blocking developers on legacy debt by using --baseline-commit diff scanning and high-confidence rules.
---
# Semgrep Diff-Aware CI & High-Signal Rollout

## Adoption Strategy
- Run `semgrep` on PRs in **diff-aware mode** (`semgrep ci` or `semgrep scan --baseline-commit origin/main`) so builds fail strictly on newly introduced high-confidence security bugs rather than thousands of pre-existing findings.
- Start blocking PRs only on `ERROR` severity / high-confidence rules (`p/security-audit` curated subset, `p/secrets`, SQLi/SSRF/XSS/auth-bypass rules) while routing `WARNING`/`INFO` rules to non-blocking audit dashboards.
- Pin ruleset versions and Semgrep CLI versions in CI so upstream rule changes do not break unrelated developer PRs mid-week.
