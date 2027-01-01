---
name: mfsexports-and-trash-retention-guardrails
description: Lock down client mount permissions and prevent forgotten trash files from exhausting chunkserver space.
---
# mfsexports.cfg Isolation & Trash Time Hygiene

## Operational Guidance
- Restrict mfsexports.cfg entries by exact client subnet CIDR with maproot=nobody:nogroup unless root-squash bypass is strictly needed.
- Set sensible default trashtime via mfssettrashtime so accidental rm mistakes remain recoverable without letting deleted terabytes linger indefinitely.
