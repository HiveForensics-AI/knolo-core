---
name: determinism-versioning-and-continue-as-new
description: Prevent NonDeterministicWorkflowError crashes across live long-running workflows.
---
# Replay Determinism, Safe Patching & Continue-As-New Caps

## Operational Guidance
- Never invoke wall-clock time, random UUIDs, or direct network I/O inside Temporal workflow code; wrap side effects in Activities and gate breaking logic edits with Worker Versioning or workflow.Patched.
- Trigger Continue-As-New well before Temporal event history reaches 10,000 events or 10 MB so replay latency and persistence load stay bounded.
