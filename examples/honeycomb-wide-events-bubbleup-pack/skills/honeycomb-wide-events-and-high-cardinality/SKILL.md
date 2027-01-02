---
name: honeycomb-wide-events-and-high-cardinality
description: Maximize Honeycomb BubbleUp diagnostic power by attaching high-cardinality business fields (tenant_id, user_id, build_sha, feature_flags) onto one wide span per service hop.
---
# Honeycomb Wide Events & High-Cardinality Design

## Instrumentation Philosophy
- Unlike traditional time-series metrics databases, `honeycomb` is built for **high-cardinality, high-dimensionality** structured events: attach `tenant_id`, `user_id`, `order_id`, `app.build_sha`, `feature_flag.*`, `db.row_count`, and `cache.hit` directly onto the request's root service span.
- Emit **one rich canonical wide event (span) per service hop** rather than 40 disconnected unstructured `console.log` lines—this enables instant **BubbleUp** comparisons showing exactly which tenant, region, or flag correlates with P99 latency or 500s.
- Keep column counts tidy (avoid dynamically creating arbitrary field names from user JSON keys; stay well below per-dataset column caps).
