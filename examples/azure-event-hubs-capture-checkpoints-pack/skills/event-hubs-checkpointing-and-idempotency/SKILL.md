---
name: event-hubs-checkpointing-and-idempotency
description: Avoid Azure Storage throttling and duplicate side effects in Event Hubs processors by checkpointing per batch after commit and enforcing consumer idempotency.
---
# Checkpointing & Consumer Resilience

## Delivery Guarantees
- Use `EventProcessorClient` backed by an **Azure Blob Storage** checkpoint container, calling `updateCheckpointAsync` **only after** a batch commits durably downstream—checkpoint every N events or every few seconds (never per individual event at 10k events/s, which throttles Blob Storage).
- Always design consumers for **at-least-once** delivery (partition rebalancing across pods or crashes between DB commit and checkpoint replay recent events) using deterministic event IDs.
- Authenticate producers and consumers via **Entra Managed Identity** (`Azure Event Hubs Data Sender` / `Data Receiver`) with `DisableLocalAuth = true`.
