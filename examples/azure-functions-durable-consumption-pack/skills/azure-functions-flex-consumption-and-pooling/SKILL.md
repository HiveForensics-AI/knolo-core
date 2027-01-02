---
name: azure-functions-flex-consumption-and-pooling
description: Eliminate cold-start latency and SNAT port exhaustion in Azure Functions using Flex Consumption always-ready instances, static HTTP/DB clients, and isolated workers.
---
# Hosting Plans & Connection Hygiene

## Runtime Performance
- Adopt **Flex Consumption** (for private VNet integration + per-function scaling + `alwaysReady` warm instances without Premium plan idle costs) and run .NET on the **Isolated Worker** model (in-process is deprecated).
- Reuse static/singleton `HttpClient` (via `IHttpClientFactory`), `CosmosClient`, `ServiceBusClient`, and SQL pools across invocations—instantiating clients per trigger causes SNAT port exhaustion (`SocketException`) under load.
- Set explicit `maximumInstanceCount` and `host.json` concurrency/prefetch caps (`maxConcurrentCalls`, `batchSize`) matched to downstream database limits.
