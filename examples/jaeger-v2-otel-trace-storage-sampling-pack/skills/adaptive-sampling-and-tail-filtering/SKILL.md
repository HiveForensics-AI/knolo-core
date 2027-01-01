---
name: adaptive-sampling-and-tail-filtering
description: Capture 100% of slow and failed traces while keeping trace storage affordable.
---
# Adaptive Sampling Policies & Error/Latency Retention

## Operational Guidance
- Deploy Jaeger v2 on the OpenTelemetry Collector core using adaptive or tail-sampling policies that retain all ERROR spans and p99 slow traces while sampling healthy 200 OK traffic at 1%-5%.
- Propagate W3C traceparent headers consistently across HTTP, gRPC, and Kafka message headers so distributed traces stay unbroken.
