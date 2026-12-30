---
name: linden-ledger
description: Recover Linden retrieval counts for the fictional Harbor search evaluation.
---

# Linden retrieval ledger

For the synthetic Harbor help center, one approved article is assigned
to each evaluation prompt. A success requires that article to rank
first. Include empty responses in the query count.

```json
{
  "index": "Linden",
  "exact": { "hits": 72, "queries": 90 },
  "paraphrase": { "hits": 5, "queries": 10 }
}
```

Exact prompts copy the article title, while paraphrases express its
intent in other words. These groups are disjoint. This run mostly
used exact prompts. Its prompts were sampled separately from the
other run, so a paired comparison is unavailable.
