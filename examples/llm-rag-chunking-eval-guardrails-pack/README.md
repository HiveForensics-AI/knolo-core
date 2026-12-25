# Production RAG Chunking, Hybrid Retrieval, Reranking & Grounded Eval Knowledge Pack

Apache-2.0 AI engineering pack for structure-aware RAG chunking, BM25+vector RRF fusion, cross-encoder reranking, citation grounding, and indirect prompt-injection defenses.

## Included Skills
- `rag-hybrid-retrieval-rrf-rerank` - RAG HybridRrfFusion (BM25 + Dense) & Cross-Encoder Reranking
- `rag-structure-chunking-citations` - RAG Structure-Aware Chunking, Contextual Headers & Verifiable Citations
- `rag-indirect-prompt-injection` - RAG Indirect Prompt Injection Isolation & Tool-Call Least Privilege

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 956fa7a684d21d9c7f781fdd08ed39c25771e4672c292f2ab7c4f47f7d8e358e`)
- Verified `stateRoot`: `sha256-61778d38a2cbcdf5e1001a10add0d030bbf02d8bfdefb1330e183a06f0a3771b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/llm-rag-chunking-eval-guardrails-pack/build.mjs
node examples/llm-rag-chunking-eval-guardrails-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
