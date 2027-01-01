---
name: metadata-balance-and-scrub-hygiene
description: Prevent ENOSPC errors caused by unallocated metadata chunks.
---
# Periodic Scrubs & Filtered Chunk Balance Guardrails

## Operational Guidance
- Run monthly btrfs scrub alongside filtered balances (btrfs balance start -dusage=50 -musage=50) rather than full unfiltered balances that wear SSDs unnecessarily.
- Keep RAID1C3 or RAID1 for metadata on multi-disk Btrfs arrays and alert when unallocated device space drops below 10 GB.
