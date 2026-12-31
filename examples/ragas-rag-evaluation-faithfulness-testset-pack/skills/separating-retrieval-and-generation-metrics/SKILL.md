---
name: separating-retrieval-and-generation-metrics
description: Track Ragas ContextPrecision, ContextRecall, Faithfulness, and AnswerRelevancy separately to diagnose RAG failures.
---
# Separating Retrieval Quality from Generation Faithfulness

## Operational Guidance
- Evaluate retrieval (ContextPrecision, ContextRecall) independently from generation (Faithfulness, ResponseRelevancy) so engineers immediately know whether a bad answer stems from chunking/embedding recall or prompt hallucination.
- Fix the evaluator LLM and embedding model versions explicitly in Ragas RunConfig so longitudinal score trends reflect pipeline changes rather than evaluator drift.
