---
name: protobuf-wire-compatibility
description: Preventing silent corruption during Protobuf evolution with reserved tags, safe type changes, and buf breaking CI gates.
---

# Protobuf Field Number Reservation, Unknown Fields & Wire Safety

## Schema Evolution Invariants
- Never reuse deleted field numbers or names: mark them `reserved 4, 9 to 11;` and `reserved "legacy_id";` so older persisted payloads never decode into a different field type.
- Keep enum zero values as `<ENUM>_UNSPECIFIED = 0` and enforce `buf breaking` in CI against the main branch before merging proto changes.
