# DeepEval LLM Unit Testing Framework, Pytest CI Regression Gates, Faithfulness Metrics & Synthetic Goldens Pack

Original Apache-2.0 engineering runbook covering DeepEval pytest integration, GEval custom rubrics, RAG faithfulness/relevancy thresholds, and deterministic cost-capped judge execution.

## Included Skills
- `pytest-ci-thresholds-and-custom-geval-rubrics` - Pytest DeepEval Gates & Calibrated GEval Rubrics
- `synthetic-golden-datasets-and-async-concurrency` - Versioned Golden Datasets & Bounded Async Evaluation
- `hallucination-and-tool-argument-verification` - Agent Tool-Call Fidelity & Hallucination Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5881bc309f57f12f9d2ae22fb12c0b5c3450723453521eee41b0079d6d0ed083`)
- Verified `stateRoot`: `sha256-006390472ce69fbfe5f6b3ec010669082abb36dc47efa41485c6768e8ba6462a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/deepeval-llm-unit-testing-pytest-ci-pack/build.mjs
node examples/deepeval-llm-unit-testing-pytest-ci-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
