# Promptfoo LLM Evaluation & Red-Teaming CI Harness, Deterministic Assertions, Caching & Provider Matrix Pack

Original Apache-2.0 engineering runbook covering Promptfoo promptfooconfig.yaml CI gates, deterministic JSON/regex/rubric graders, response caching, and automated prompt-injection red-teaming.

## Included Skills
- `deterministic-graders-and-ci-thresholds` - Layered Deterministic Assertions & CI Quality Gates
- `cache-pinning-and-provider-concurrency-caps` - Response Caching & Rate-Limit-Safe Concurrency Caps
- `automated-redteam-injection-and-pii-probes` - Automated Promptfoo Red-Teaming & Tool-Abuse Guards

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 49d9f6a1999b59b6ea7632f24c435b290b47417689543bc0010ef6de692e4bdc`)
- Verified `stateRoot`: `sha256-3acd6176dc6c93b7a435380b1bc8a7b7c9c2b1af9a37359be711a03ded79f707`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/promptfoo-llm-redteam-ci-evaluation-pack/build.mjs
node examples/promptfoo-llm-redteam-ci-evaluation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
