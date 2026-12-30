---
name: bm25-index-key-fields-and-tokenizers
description: Build ParadeDB pg_search BM25 indexes with immutable key_field, explicit text tokenizers, and fast fields.
---
# ParadeDB BM25 Index Design, Tokenizers & Fast Fields

## Operational Guidance
- Create pg_search BM25 indexes referencing an immutable integer or UUID key_field, configure language-appropriate stemmers for prose fields, and keep exact IDs or tags on raw/keyword tokenizers.
- Include frequently filtered scalar columns (tenant_id, status, created_at) as fast fields inside the BM25 index so filtered top-K searches push predicates into Tantivy instead of re-checking thousands of heap rows.
