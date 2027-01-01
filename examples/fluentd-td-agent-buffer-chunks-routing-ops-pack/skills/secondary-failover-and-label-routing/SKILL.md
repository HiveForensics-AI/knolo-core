---
name: secondary-failover-and-label-routing
description: Keep complex log pipelines readable and capture unparseable or rejected chunks safely.
---
# @LABEL Pipeline Isolation & Secondary Dead-Letter Sinks

## Operational Guidance
- Organize multi-tenant parsing and filtering using explicit <label @APP> blocks instead of deeply nested wildcard match tags.
- Attach a <secondary> @type file sink to critical network outputs so chunks that exhaust retries or hit mapping errors are preserved on disk for replay.
