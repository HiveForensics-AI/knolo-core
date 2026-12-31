---
name: cache-directives-and-pii-omission-headers
description: Enable Helicone-Cache-Enabled for deterministic prompts and omit sensitive request/response bodies when required.
---
# Deterministic Prompt Caching & Sensitive Payload Omission

## Operational Guidance
- Enable Helicone-Cache-Enabled: true with explicit Cache-Control max-age and Cache-Seed on deterministic classification, extraction, and embedding workflows to slash repeat token spend.
- Set Helicone-Omit-Request / Helicone-Omit-Response headers on HIPAA/PCI routes so Helicone still tracks latency and token spend without persisting raw user prompts.
