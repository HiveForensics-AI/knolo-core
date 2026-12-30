---
name: capability-allowlists-and-spin-toml
description: Pin exact allowed_outbound_hosts and key_value_stores per component in Fermyon Spin spin.toml manifests.
---
# Spin Component Capability Allowlists & Least-Privilege Egress

## Operational Guidance
- Declare narrow allowed_outbound_hosts (exact https://api.example.com origins rather than wildcard *) and explicit key_value_stores / sqlite_databases bindings per component in spin.toml so each WebAssembly handler fails closed on unauthorized network egress.
- Inject runtime configuration via Spin variables backed by Vault/Kubernetes secret providers instead of baking API keys into spin.toml or compiled .wasm binaries.
