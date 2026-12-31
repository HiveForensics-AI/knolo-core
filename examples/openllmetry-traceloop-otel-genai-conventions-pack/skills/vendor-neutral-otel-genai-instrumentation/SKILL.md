---
name: vendor-neutral-otel-genai-instrumentation
description: Emit standardized OpenTelemetry gen_ai.* attributes via OpenLLMetry so traces work across Tempo, Phoenix, and Datadog.
---
# Vendor-Neutral GenAI Semantic Conventions & OTLP Routing

## Operational Guidance
- Initialize Traceloop.init(app_name=..., disable_batch=False) once at process startup so OpenAI, Anthropic, Bedrock, LangChain, and vector DB calls emit standard gen_ai.usage.input_tokens and gen_ai.request.model spans over OTLP.
- Annotate high-level agent workflows and sub-tasks with @workflow and @task decorators to preserve parent-child trace context across async worker boundaries.
