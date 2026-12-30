---
name: sandboxed-execution-and-worker-isolation
description: Run Activepieces with AP_EXECUTION_MODE=SANDBOXED/SANDBOX_CODE_ONLY on dedicated worker pods.
---
# Sandboxed Code-Step Execution & App/Worker Role Separation

## Operational Guidance
- Split production Activepieces into AP_CONTAINER_TYPE=APP (API/UI/webhooks) and AP_CONTAINER_TYPE=WORKER replicas backed by Redis BullMQ and PostgreSQL so heavy custom TypeScript code steps never stall incoming webhook ingestion.
- Enable AP_EXECUTION_MODE=SANDBOXED (or SANDBOX_CODE_ONLY) with tight AP_SANDBOX_MEMORY_LIMIT and AP_FLOW_TIMEOUT_SECONDS ceilings so user-authored scripts cannot read host environment variables or exhaust worker RAM.
