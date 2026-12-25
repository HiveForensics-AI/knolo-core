---
name: rag-structure-chunking-citations
description: Splitting along document headings/tables, prepending document/section context, and grounding claims to chunk IDs.
---

# RAG Structure-Aware Chunking, Contextual Headers & Verifiable Citations

## Context Preservation & Grounding
- Split documents along semantic boundaries (headings, paragraphs, tables, code blocks) rather than blind fixed character cuts, and prepend document title + section breadcrumb metadata to each chunk before embedding.
- Require inline citation IDs referencing retrieved chunks, abstain cleanly when retrieval scores fall below calibrated confidence thresholds, and measure Context Recall, Faithfulness, and Answer Relevancy on a golden eval set before changing chunk size or models.
