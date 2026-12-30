---
name: scoped-namespace-capture-and-kfl-queries
description: Scope Kubeshark tap targets to specific namespaces/pods and isolate anomalies with KFL filters.
---
# Targeted Pod Sniffing & Precision KFL Protocol Queries

## Operational Guidance
- Always start Kubeshark with explicit namespace and pod regex selectors (tap.namespaces, tap.podRegex) rather than tapping the entire cluster so worker DaemonSets keep CPU, memory, and disk capture overhead minimal.
- Use Kubeshark Filter Language (KFL) expressions (for example http and response.status >= 500 or grpc and elapsedTime > 300) to isolate failing microservice calls across HTTP/2, gRPC, GraphQL, Kafka, and Redis.
