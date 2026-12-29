# MCP Server and Tool Execution Tail-Latency Diagnostics

## Hazard

In agentic pipelines, 70%–90% of end-to-end p99 latency often originates in hung Model Context Protocol (MCP) stdio transports, unbuffered subprocess deadlocks, or unbounded external HTTP fetches inside tool handlers rather than LLM inference itself. Without per-phase timing and explicit timeout budgets, operators misdiagnose tool stalls as model slowness.

## Checklist

1. Instrument every MCP tool call with distinct attributes for transport type (`mcp.transport = "stdio" | "streamable_http"`), server identifier (`mcp.server.name`), and payload byte sizes (`mcp.request.bytes`, `mcp.response.bytes`).
2. Enforce explicit per-tool wall-clock deadlines (`timeout_ms`) and record `tool.timed_out = true` plus the exact elapsed duration when a deadline triggers, instead of letting the parent agent span hang until gateway timeout.
3. For stdio MCP servers, separate subprocess spawn/handshake latency (`mcp.initialize`) from steady-state `tools/call` latency so cold-start overhead is not conflated with per-call regressions.
4. Track structured error classes (`validation_error`, `policy_denied`, `upstream_5xx`, `transport_closed`) on `execute_tool` spans to distinguish deterministic policy rejections from transient infrastructure faults.
5. Set p95 and p99 latency SLO alerts per `gen_ai.tool.name` and emit a trace waterfall artifact whenever a tool exceeds 2x its baseline p95 budget.
