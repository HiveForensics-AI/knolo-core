---
name: hallucination-and-tool-argument-verification
description: Verify exact tool-call parameter fidelity alongside semantic answer accuracy for production AI agents.
---
# Agent Tool-Call Fidelity & Hallucination Guardrails

## Operational Guidance
- Include retrieval_context and tools_called / expected_tools on every agent LLMTestCase so DeepEval catches hallucinated tool arguments or ignored retrieval chunks before release.
- Track metric score distributions across commits and fail builds only on statistically meaningful drops rather than single noisy rubric samples.
