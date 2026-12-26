# OpenTelemetry GenAI Span Taxonomy & Context Propagation

## Hazard

Production multi-agent workflows frequently emit disconnected root spans whenever an LLM orchestration loop hands off work to a worker thread, async task queue, or MCP tool subprocess. Without explicit OpenTelemetry GenAI semantic conventions (`gen_ai.operation.name`, `gen_ai.agent.name`, `gen_ai.tool.name`) and explicit W3C `traceparent` context propagation, trace waterfalls fracture into unlinked fragments and root-cause attribution across agent hops becomes impossible.

## Checklist

1. Wrap every top-level agent turn in an `invoke_agent` span (`gen_ai.operation.name = "invoke_agent"`, `gen_ai.agent.name`, `gen_ai.conversation.id`) so all downstream model calls and tool executions share a single `trace_id`.
2. Emit child `chat` spans (`gen_ai.operation.name = "chat"`, `gen_ai.request.model`, `gen_ai.response.model`, `gen_ai.system`) around every LLM provider round-trip, never merging multiple retries into a single opaque span.
3. Emit child `execute_tool` spans (`gen_ai.operation.name = "execute_tool"`, `gen_ai.tool.name`, `gen_ai.tool.call.id`) around every tool invocation, and inject the active W3C `traceparent` header into outbound HTTP or MCP JSON-RPC `_meta` envelopes.
4. Across Python `ThreadPoolExecutor` or Node.js worker pools, explicitly capture and attach the parent OpenTelemetry `Context` (`context.get_current()` / `context.attach(ctx)`) before executing child spans; never rely on implicit thread-local inheritance.
5. Verify in unit tests that every emitted span except the root `invoke_agent` span carries a non-null `parent_span_id` belonging to the same `trace_id`.
