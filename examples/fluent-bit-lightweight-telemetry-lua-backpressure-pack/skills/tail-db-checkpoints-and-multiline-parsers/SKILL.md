---
name: tail-db-checkpoints-and-multiline-parsers
description: Prevent duplicate log ingestion across pod restarts and reassemble Java/Python stacktraces accurately.
---
# Tail SQLite Checkpoints & Multiline Stacktrace Parsing

## Operational Guidance
- Always configure DB /var/log/flb_kube.db with DB.locking true and Mem_Buf_Limit on tail inputs so Fluent Bit tracks exact file offsets across container restarts.
- Use built-in multiline.parser (docker, cri, go, python, java) at the input stage rather than fragile downstream regex stitching.
