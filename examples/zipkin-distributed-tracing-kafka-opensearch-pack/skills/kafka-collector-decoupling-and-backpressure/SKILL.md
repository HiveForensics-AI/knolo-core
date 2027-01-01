---
name: kafka-collector-decoupling-and-backpressure
description: Decouple high-volume span emitters from OpenSearch storage spikes with Kafka-backed Zipkin collectors.
---
# Kafka/RabbitMQ Collector Ingestion & Backpressure

## Operational Guidance
- Route production B3/OTel spans through Kafka into Zipkin collector workers instead of direct synchronous HTTP POSTs so storage hiccups never drop trace bursts.
- Enable Zipkin Prometheus /prometheus metrics to alert on zipkin_collector_messages_dropped and Kafka consumer lag.
