---
name: collection-api-rules-and-field-guards
description: Lock every PocketBase collection with explicit list/view/create/update/delete API rules and field modifiers.
---
# Fail-Closed Collection API Rules & Privilege-Escalation Guards

## Operational Guidance
- Never leave PocketBase collection API rules blank unless the resource is intentionally world-public; explicitly require @request.auth.id != '' and ownership checks (@request.auth.id = owner) on list, view, update, and delete rules.
- Block client mass-assignment of privileged columns (role, plan, verified, credits) using explicit :isset=false guards in create/update rules or server-side Go/JS hooks.
