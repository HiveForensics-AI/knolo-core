# SGLang RadixAttention & RadixCachePrefixReuse Design

## Maximizing Multi-Turn & Agentic Cache Hits
SGLang retains KV-cache entries in an LRU radix tree across requests (`RadixCachePrefixReuse`) instead of discarding KV blocks when a request finishes.
- Structure prompts strictly from most-static to most-dynamic: system instructions -> tool definitions -> shared RAG corpus -> conversation history -> user query -> per-request metadata.
- Never inject a volatile timestamp or random trace ID at byte 0 of the system prompt; a single changed early token invalidates the entire downstream radix subtree.
- Route multi-turn sessions and shared-prefix batches through `sglang-router` (cache-aware load balancing) so consecutive turns land on the worker whose GPU already caches their radix prefix.\n