---
name: openruntimes-sandbox-and-worker-scaling
description: Bound Appwrite Function CPU, memory, and execution timeouts while scaling queue workers independently.
---
# OpenRuntimes Resource Guardrails & Queue Worker Scaling

## Operational Guidance
- Configure strict _APP_FUNCTIONS_CPUS, _APP_FUNCTIONS_MEMORY, and _APP_FUNCTIONS_TIMEOUT ceilings in Appwrite so runaway user functions cannot starve sibling containers or exhaust host RAM.
- Scale Appwrite background workers (worker-databases, worker-webhooks, worker-mails, worker-functions) horizontally aligned with Redis queue depth so webhook bursts never slow interactive API requests.
