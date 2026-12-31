---
name: pytest-ci-thresholds-and-custom-geval-rubrics
description: Run DeepEval assertions in pytest with calibrated thresholds and deterministic pre-checks before LLM judges.
---
# Pytest DeepEval Gates & Calibrated GEval Rubrics

## Operational Guidance
- Structure LLM tests with LLMTestCase + assert_test inside pytest, gating PR merges on core RAG metrics (FaithfulnessMetric, ContextualRelevancyMetric, ToolCorrectnessMetric) paired with strict schema checks.
- Pin judge model versions and temperature=0 in custom GEval metrics with explicit evaluation_steps so rubric scores stay reproducible across CI runs.
