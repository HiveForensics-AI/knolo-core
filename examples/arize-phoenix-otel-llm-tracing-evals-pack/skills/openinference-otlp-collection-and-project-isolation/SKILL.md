---
name: openinference-otlp-collection-and-project-isolation
description: Emit standardized OpenInference OTLP spans to Arize Phoenix separated cleanly by project and environment.
---
# OpenInference OTLP Ingestion & Project Isolation

## Operational Guidance
- Use OpenInference instrumentors exporting over OTLP gRPC/HTTP with explicit openinference.project.name resource attributes separating dev, staging, and prod agent pipelines.
- Configure BatchSpanProcessor queue sizes and export timeouts defensively so high-throughput agent bursts drop telemetry gracefully rather than back-pressuring user requests.
