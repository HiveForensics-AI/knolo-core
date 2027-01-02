---
name: semgrep-custom-guardrail-rules-and-tests
description: Encode internal secure-by-default frameworks into custom Semgrep YAML rules verified with semgrep --test ruleid:/ok: fixtures.
---
# Custom Organization Guardrails & Rule Testing

## Secure Defaults
- Write custom Semgrep rules enforcing your own codebase's safe wrappers (e.g. banning raw `dangerouslySetInnerHTML`, raw `execSync`, unauthenticated route handlers, or direct `window.location.hostname` reads) with actionable `message:` and `fix:` hints.
- Use `mode: taint` (`pattern-sources`, `pattern-sanitizers`, `pattern-sinks`) for injection/SSRF classes to track untrusted HTTP inputs accurately with minimal false positives.
- Pair every custom `.yaml` rule with a sibling test fixture containing `# ruleid: my-rule` and `# ok: my-rule` cases verified in CI via `semgrep --test`.
