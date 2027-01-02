# LLM Structured Outputs, Tool-Calling Guardrails & Prompt Injection Defense Knowledge Pack

Original Apache-2.0 engineering runbook covering strict JSON Schema constrained decoding, idempotent tool execution, indirect prompt-injection isolation, and token budget caps.

## Included Skills
- `strict-json-schema-constrained-decoding` - Strict JSON Schema Decoding, Refusal Handling & Semantic Validation
- `tool-calling-idempotency-and-sandboxing` - Agent Tool Execution Allowlists, Idempotency & Budget Ceilings
- `indirect-prompt-injection-isolation` - Indirect Prompt Injection Isolation & Untrusted Data Delimiters

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9af025055168a187bd21a25b848aa3ab1765233c7b473b4ea16d5bcca52c15e9`)
- Verified `stateRoot`: `sha256-f67d1956a4fc9d6e7c7f11b63774766db55c53eb7712376d4f0cc3482cc63fb1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/openai-structured-outputs-tool-calling-pack/build.mjs
node examples/openai-structured-outputs-tool-calling-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
