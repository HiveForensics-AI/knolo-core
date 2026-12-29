# Field Numbers, `reserved` Ranges, and ProtoJSON Stability

Deleting a field and later reusing its tag number for a different type or meaning is the #1 cause of silent data corruption in long-lived RPC fleets and persisted event logs.

## Mandatory deletion and reservation discipline

- NEVER reuse a retired field number or enum numeric value in a message that has ever been deployed or stored on disk.
- Immediately add `reserved 14, 15;` (and `reserved "legacy_token";` in proto3/Editions to guard ProtoJSON and textproto consumers) whenever removing a field.
- Note that ProtoJSON (`google.protobuf.json_format`) serializes field names in `lowerCamelCase` (unless overridden by `json_name`): renaming a field is binary-safe on wire format ONLY, and is a **BREAKING CHANGE** for ProtoJSON / gRPC-Gateway / REST-transcoded clients!
- Assign field numbers `1..15` (1-byte tag encoding) to the most frequent fields; avoid ever touching the protobuf internal reserved range `19000..19999`.
