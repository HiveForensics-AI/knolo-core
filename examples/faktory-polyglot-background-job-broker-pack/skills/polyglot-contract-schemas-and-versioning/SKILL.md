---
name: polyglot-contract-schemas-and-versioning
description: Version Faktory JSON job arguments cleanly across Go, Python, Node, and Ruby producers and workers.
---
# Versioned Polyglot Job Contracts & Strict Queue Routing

## Operational Guidance
- Pass compact versioned JSON objects (carrying explicit entity IDs and schema_version, never giant raw binary payloads) between Faktory producers and polyglot workers so rolling upgrades across languages stay backward-compatible.
- Route language-specific workloads (for example ml_python, billing_go, mailer_node) into dedicated named Faktory queues so each worker pool pulls only job types it implements.
