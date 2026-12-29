# `oneof`, Repeated Fields, `map<K,V>`, and Parser Safety

Composite field evolutions carry subtle wire interactions when messages cross old and new binaries simultaneously.

## Composite evolution rules

- Moving an existing field INTO a new `oneof` is generally unsafe if older binaries populate multiple fields simultaneously (last field on wire wins and wipes earlier `oneof` members silently); moving a single standalone field into a brand-new single-member `oneof` can be safe only if callers respect single-field semantics.
- Splitting a `oneof` back into separate fields is unsafe if older clients expect mutual exclusion.
- `map<K, V> items = 5;` is wire-equivalent to `repeated MapEntry items = 5;` (`message MapEntry { K key = 1; V value = 2; }`), so duplicate keys follow last-write-wins semantics and map iteration order is NOT deterministic — never hash serialized raw protobuf bytes directly for cryptographic signatures without canonical framing!
- Enforce parser recursion depth limits (default 100) and total message byte caps before `ParseFromString` / `Unmarshal` on untrusted network frames to block deeply nested message DoS.
