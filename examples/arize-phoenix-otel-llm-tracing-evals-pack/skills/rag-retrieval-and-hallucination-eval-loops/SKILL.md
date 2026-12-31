---
name: rag-retrieval-and-hallucination-eval-loops
description: Audit RAG chunk relevance, hallucination rates, and tool-selection accuracy using Phoenix Experiments.
---
# RAG Retrieval Diagnostics & Experiment Regression Tracking

## Operational Guidance
- Log retrieved document IDs, similarity scores, and chunk contents as RETRIEVER spans so Phoenix evaluations distinguish retrieval misses from generator hallucinations.
- Run versioned Phoenix Experiments whenever changing chunk sizes, rerankers, or system prompts and compare precision@k and latency side by side.
