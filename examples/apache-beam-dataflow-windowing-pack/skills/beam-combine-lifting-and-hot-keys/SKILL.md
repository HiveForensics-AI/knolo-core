---
name: beam-combine-lifting-and-hot-keys
description: Prevent OOMKills and straggler workers in Apache Beam by replacing GroupByKey aggregations with Combine.perKey, withHotKeyFanout, and Reshuffle.
---
# Hot-Key Mitigation & Combiner Optimization

## Performance Patterns
- Prefer `Combine.perKey` (which performs pre-shuffle local combining on map workers) over `GroupByKey` + manual iteration whenever computing sums, counts, sketches, or top-K.
- Mitigate skewed keys (like `null` or bot user IDs) with `Combine.perKey(...).withHotKeyFanout(...)` so one worker never buffers millions of elements for a single key.
- Insert an intentional `Reshuffle` only after high-fanout 1-to-N `FlatMap`/`ParDo` stages to break Beam stage fusion and unlock parallel downstream processing.
