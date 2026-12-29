---
name: encoding
description: Investigate unreadable characters before editing imported text.
---

# Check the source bytes

If a label looks like garbled text, keep the original bytes and ask which
encoding produced the file. For example, the bytes `63 61 66 c3 a9` spell
`café` in UTF-8. Reading the same bytes as Latin-1 yields five characters
instead of four.

Decode a known record with the declared encoding in strict mode. Check the
result against the supplier's sample. A successful round trip alone cannot
identify an encoding. Both decoders can reproduce those five bytes.
