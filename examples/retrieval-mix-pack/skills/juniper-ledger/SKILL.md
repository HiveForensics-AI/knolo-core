---
name: juniper-ledger
description: Recover Juniper retrieval counts for the fictional Harbor search evaluation.
---

# Juniper retrieval ledger

In the synthetic Harbor help center, each evaluation prompt has exactly
one approved article. Count a success when that article ranks first.
Denominators include queries with no result. Each prompt belongs to
exactly one group.

```json
{
  "index": "Juniper",
  "exact": { "hits": 9, "queries": 10 },
  "paraphrase": { "hits": 54, "queries": 90 }
}
```

Exact prompts reuse the article title. Paraphrases express the same
intent in other words. The test set oversamples paraphrases. The sample
describes this run and does not estimate the production traffic mix.
