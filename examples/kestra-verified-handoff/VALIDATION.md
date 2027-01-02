# Validation evidence (Dec 27, 2026)

The real local Kestra OSS 1.3.17 server imported this flow as revision 1, using Shell Commands 1.7.3, Java 21 and a local authenticated loopback instance. Four separate executions took the actual branches. The synthetic valid handoff reached `release_synthetic_handoff`; each negative case reached `hold_for_review` and `stop_handoff` with no release task or handoff file. All four receipt producer and review tasks succeeded, because a controlled hold is an explicit decision, not a setup error. The three FAILED execution states are deliberate guardrail outcomes. The local runtime was stopped after verification.

| case | Kestra execution | review | receipt CLI | release task |
|---|---|---|---|---|
| valid | SUCCESS | ALLOW | accepted | SUCCESS |
| unrelated | FAILED (intended) | HOLD | accepted | absent |
| partial | FAILED (intended) | HOLD | accepted | absent |
| corrupt | FAILED (intended) | HOLD | rejected | absent |

See `kestra-evidence/summary.json`, individual execution state JSON records, and corresponding output receipt, observations, decision and (only valid) handoff files copied from Kestra internal storage. No secrets or actual user memories appear in these fictional artifacts. The local-only execution IDs are evidence identifiers, not live URLs. `python3 -m unittest -v orchestrate_test.py` passed 4 tests; direct calls independently exercised all four scenarios. The pinned pack is reused from the author's prior Lane 3 project; the orchestration, artifact transfer and failure branching are new.

The full upstream Knolo monorepo release check has not yet run; no PR or public change made. Tested on Linux with pinned npm packages `@knolo/cli@6.2.11`, `@knolo/mcp@0.2.4`, and `@knolo/box@0.1.2` as in the published pack; no LLM, model billing, proxy server, public deployment, or real-world authorization. For production deployments, use a trusted task runner and security review.
