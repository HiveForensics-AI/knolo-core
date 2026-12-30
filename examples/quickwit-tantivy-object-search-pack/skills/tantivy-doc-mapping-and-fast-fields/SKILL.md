---
name: tantivy-doc-mapping-and-fast-fields
description: Design Quickwit index doc_mapping with selective fast fields, tokenizers, and timestamp pruning.
---
# Tantivy Doc Mapping, Fast Fields & Split Timestamp Pruning

## Operational Guidance
- Declare an explicit timestamp_field and mark only aggregation/sort columns with fast=true so Quickwit prunes irrelevant S3 splits via min/max timestamp metadata and keeps columnar fast-field footprint compact.
- Choose raw tokenizer for identifiers (trace_id, tenant_id, http_method) and default tokenizer only for prose message fields to prevent false partial matches and bloated inverted indexes.
