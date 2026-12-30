---
name: debuginfo-upload-and-symbolization
description: Strip production binaries cleanly while uploading separate debuginfo symbols to Parca during CI builds.
---
# Stripped Production Binaries & CI Debuginfo Symbolization

## Operational Guidance
- Keep production container images small by stripping symbols into separate debuginfo artifacts and uploading them in CI via parca-debuginfo upload keyed by ELF Build-ID.
- Verify symbolization coverage in Parca UI after every base-image or compiler upgrade so flamegraphs show exact function names and file:line links rather than raw hex addresses.
