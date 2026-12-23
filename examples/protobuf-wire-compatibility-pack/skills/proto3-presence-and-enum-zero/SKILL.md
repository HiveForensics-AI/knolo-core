# Proto3 Presence, Zero Defaults, and Open Enum Semantics

In proto3, implicit-presence scalar fields CANNOT distinguish "unset" from explicit `0`, `false`, or `""` because default values are omitted on the wire.

## Explicit presence and `UNSPECIFIED = 0` enums

- Mark fields `optional` (proto3.15+ or Editions explicit field presence) whenever callers need to distinguish omitted fields from zero/false (for example `optional uint32 retry_limit = 3;` or partial `PATCH` updates paired with `google.protobuf.FieldMask`).
- Every proto3 enum MUST define `0` as `<ENUM_NAME>_UNSPECIFIED = 0` (never a live operational state like `ACTIVE = 0` or `ADMIN = 0`), because an unset or defaulted enum field silently evaluates to `0`!
- Remember proto3 enums are **open**: an older server receiving a newly added enum value `7` preserves integer `7` verbatim rather than rejecting the message — ALWAYS write a default/unknown branch in `switch` statements that fails closed on unrecognized enum integers!
