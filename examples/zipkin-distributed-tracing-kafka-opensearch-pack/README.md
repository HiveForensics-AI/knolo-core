# Apache Zipkin Distributed Tracing, Kafka/RabbitMQ Collector, OpenSearch Storage & Sampling Pack

Original Apache-2.0 engineering runbook covering Zipkin collector decoupling via Kafka, OpenSearch/Elasticsearch index rotation, B3/W3C propagation, and tail-friendly sampling.

## Included Skills
- `kafka-collector-decoupling-and-backpressure` - Kafka/RabbitMQ Collector Ingestion & Backpressure
- `opensearch-index-retention-and-sharding` - OpenSearch Daily Index Sizing & ISM Retention
- `b3-w3c-propagation-and-sampling-discipline` - B3 & W3C TraceContext Propagation & Smart Sampling

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 48d128cdd04c7c6a30490ea623d1030163857f7a0c0a057e2ae91262bd6f0227`)
- Verified `stateRoot`: `sha256-7a2593bf7bd7d643802f4fe9accc7990113254c0de36f4777dc8f478e056486b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/zipkin-distributed-tracing-kafka-opensearch-pack/build.mjs
node examples/zipkin-distributed-tracing-kafka-opensearch-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
