# Token Accounting, Streaming Chunks, and Retry Attribution

## Hazard

Naive LLM instrumentation either drops token counts on streamed responses (where providers emit usage only on the final SSE chunk) or sums cumulative retry counters across wrapper spans, inflating reported spend by 2x–5x. Conversely, swallowing failed provider attempts hides retry storms that silently burn rate limits and token budgets.

## Checklist

1. Record `gen_ai.usage.input_tokens` and `gen_ai.usage.output_tokens` strictly on the leaf `chat` span for each concrete HTTP attempt; never copy leaf token counts onto parent `invoke_agent` spans without a distinct aggregate attribute name.
2. For streaming completions, enable provider usage-in-stream flags (e.g., `stream_options: {"include_usage": true}`) and buffer the final usage chunk before calling `span.end()`.
3. Tag every retry attempt with `retry.attempt` (1-based integer) and `error.type` (e.g., `RateLimitError`, `TimeoutError`), and set OpenTelemetry span status to `ERROR` on failed attempts even when a later retry succeeds.
4. Always record `gen_ai.response.model` separately from `gen_ai.request.model` so silent model-alias routing or fallback switches (e.g., flagship to mini model) remain auditable in cost breakdowns.
5. Enforce a per-trace token budget assertion in CI (`sum(input_tokens + output_tokens) <= max_budget`) to catch infinite tool-call loops before deployment.
