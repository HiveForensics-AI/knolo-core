---
name: deterministic-graders-and-ci-thresholds
description: Layer cheap deterministic Promptfoo assertions ahead of LLM-rubric judges and enforce CI pass-rate thresholds.
---
# Layered Deterministic Assertions & CI Quality Gates

## Operational Guidance
- Run fast zero-cost assertions (is-json, contains-json, javascript, python, latency, cost) before llm-rubric or factuality graders so schema or tool-call regressions fail immediately without burning judge tokens.
- Configure promptfoo eval --ci --fail-on-error with explicit threshold values and output JUnit/JSON artifacts so pull requests block automatically on accuracy or latency regressions.
