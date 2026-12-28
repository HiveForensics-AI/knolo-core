---
name: azure-functions-durable-determinism-rules
description: Prevent NondeterministicWorkflowException and duplicate side effects in Azure Durable Functions by banning raw I/O, DateTime.Now, and random GUIDs inside orchestrators.
---
# Durable Functions Determinism Contracts

## Replay Safety
- Remember `azure-functions` Durable Orchestrators **replay from line 1** on every `await` resume: never perform direct HTTP/DB I/O, read `Date.now()` / `DateTime.UtcNow`, or generate `crypto.randomUUID()` inside an orchestrator—always use replay-safe `context.df.currentUtcDateTime`, `context.df.newGuid()`, and offload all I/O to **Activity Functions**.
- Keep orchestrator history small by using **Eternal Orchestrations** (`continueAsNew`) for periodic loops and splitting large fanouts into sub-orchestrators with bounded concurrency.
- Version orchestrator code side-by-side (or drain/use Durable Task versioning) when changing activity call sequences so in-flight orchestrations do not fail replay.
