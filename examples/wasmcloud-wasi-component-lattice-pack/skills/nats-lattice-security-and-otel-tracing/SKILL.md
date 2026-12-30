---
name: nats-lattice-security-and-otel-tracing
description: Harden the underlying wasmCloud NATS JetStream lattice with NKeys/JWTs and enable OTLP observability.
---
# NATS Lattice Authentication & Distributed OTLP Observability

## Operational Guidance
- Secure the wasmCloud NATS control/RPC lattice with TLS and isolated NATS accounts/NKeys per environment (dev, staging, prod) so development hosts can never accidentally join a production lattice.
- Enable wasmCloud OpenTelemetry export (WASMCLOUD_OBSERVABILITY_ENABLED=true) across hosts and capability providers so cross-host RPC calls over NATS stitch into unified distributed traces.
