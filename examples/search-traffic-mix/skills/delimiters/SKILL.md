---
name: delimiters
description: Check a delimited file whose header has fewer fields than expected.
---

# Diagnose a separator mismatch

CSV042 reports a single column where the schema requires three fields.
Try the header and a data row with the supplier's declared delimiter.
For example, use a semicolon to read the following two records.

```text
code;city;note
AT9;Graz;"west; depot"
```

A comma reader sees one field per record. A naive split at each semicolon
creates four fields in the second record. Use a reader that respects quotes
and confirm both records contain three fields before loading the rest.
