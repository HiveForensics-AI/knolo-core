---
name: schema-registry-compatibility-and-evolution
description: Prevent consumer deserialization crashes across Kafka topics by enforcing BACKWARD_TRANSITIVE compatibility and mandatory Avro default values.
---
# Schema Registry Compatibility & Safe Evolution

## Contract Rules
- Set global Schema Registry compatibility to `BACKWARD_TRANSITIVE` (or `FULL_TRANSITIVE` for long-retention compacted topics) and upgrade **consumers before producers** under BACKWARD mode.
- In `avro` schemas, every newly added optional field **must** declare a union with `"null"` first and an explicit `"default": null` (e.g. `{"name": "tier", "type": ["null", "string"], "default": null}`); never change a field's type or reuse a deleted Protobuf field tag number.
- Never disable schema compatibility checks (`NONE`) on production subjects.
