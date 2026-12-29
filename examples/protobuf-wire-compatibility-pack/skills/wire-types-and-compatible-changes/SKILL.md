# Protobuf Wire Types and Compatible Type Changes

On the wire, Protocol Buffers encodes ONLY field numbers (`tag >> 3`) and 3-bit wire types (`0` Varint, `1` I64, `2` LEN, `5` I32) — field names are NEVER sent in binary framing (only in ProtoJSON!).

## Binary-compatible vs breaking scalar swaps

- `int32`, `uint32`, `int64`, `uint64`, and `bool` all share wire type `0` (Varint) and are wire-compatible ONLY within overlapping numeric ranges (note: negative `int32` serializes as a 10-byte two's-complement varint, so decoding as `uint32` truncates or wraps!).
- `sint32` and `sint64` use ZigZag encoding (`(n << 1) ^ (n >> 31)`): swapping `int32` <-> `sint32` or `int64` <-> `sint64` SILENTLY CORRUPTS every value even though both use wire type `0`!
- `fixed32`/`sfixed32`/`float` (wire type `5`, I32) and `fixed64`/`sfixed64`/`double` (wire type `1`, I64) are NEVER wire-compatible with varint types (`int32`/`int64`).
- `string`, `bytes`, submessages, and packed repeated primitives all use wire type `2` (LEN); `string` -> `bytes` is safe, whereas `bytes` -> `string` fails UTF-8 validation in proto3 if arbitrary binary bytes exist.
