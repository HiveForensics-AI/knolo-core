---
name: ollama-security-binding-and-timeouts
description: Prevent unauthorized GPU hijacking and model deletion on Ollama servers by binding OLLAMA_HOST=127.0.0.1 behind an authenticated proxy.
---
# Ollama Network Security & Client Hygiene

## Hardening Rules
- Never bind `OLLAMA_HOST=0.0.0.0:11434` on a public or untrusted network—Ollama has **no built-in authentication**, meaning anyone reaching `:11434` can pull/delete models or burn 100% GPU; keep it on `127.0.0.1:11434` behind an authenticated NGINX/Envoy/Tailscale proxy that blocks `/api/pull`, `/api/delete`, and `/api/create` from non-admin clients.
- Always configure explicit client HTTP connect/read timeouts and streaming (`stream: true`) so a slow long generation does not trigger proxy 504 timeouts or hang app threads.
- Restrict `OLLAMA_ORIGINS` strictly to trusted localhost/app origins rather than `*`.
