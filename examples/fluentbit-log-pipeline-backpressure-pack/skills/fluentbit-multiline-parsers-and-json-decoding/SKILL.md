---
name: fluentbit-multiline-parsers-and-json-decoding
description: Reassemble Java/Python/Go stack traces cleanly in Fluent Bit using native multiline.parser rules and CRI decoders.
---
# Multiline Stack Traces & Low-CPU Parsing

## Parsing Hygiene
- Use Fluent Bit native `multiline.parser cri, java, python, go` inside the `tail` input plugin rather than legacy deprecated `Multiline` regex options.
- Decode JSON log payloads selectively (`Decode_Field_As escaped_utf8 log do_next`) and cap `Buffer_Max_Size` (e.g. `256k`) with `Skip_Long_Lines On` so a single 50 MB dump line cannot stall tailing.
- Avoid backtracking regex filters (`.*.*`) on high-volume streams; prefer Lua only when structured `modify`/`nest` filters cannot express the transform.
