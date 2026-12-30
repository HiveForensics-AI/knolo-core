---
name: minimal-entity-slice-and-decision-audit
description: Hydrate bounded entity slices per authorization request and log Cedar decision diagnostics without leaking secrets.
---
# Bounded Entity-Slice Loading & Auditable Decision Receipts

## Operational Guidance
- Load only the minimal entity slice needed for a single request (principal, direct parent groups/roles, target resource, and parent hierarchy) with strict depth limits rather than loading the entire tenant directory into memory.
- Emit structured authorization logs recording `decision`, matching `determining_policies`, `errors`, principal UID, action, and resource UID—never raw JWTs or PII context payloads—so denied requests are immediately debuggable.
