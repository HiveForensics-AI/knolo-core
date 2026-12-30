---
name: ragengine-and-cost-guardrails
description: Protect KAITO inference endpoints with internal ingress/auth, autoscaling bounds, and GPU utilization alerts.
---
# Endpoint Access Hardening & GPU Utilization Cost Guardrails

## Operational Guidance
- Place KAITO Workspace inference Services behind an authenticated API gateway (LiteLLM/Envoy/NGINX) enforcing API keys, token rate limits, and max_tokens caps rather than exposing raw vLLM ports directly.
- Monitor DCGM GPU duty cycle, KV-cache utilization, and TTFT/TPOT latency metrics so under-utilized GPU nodes are consolidated or scaled down promptly outside peak hours.
