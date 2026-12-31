---
name: quorum-and-diskless-tiebreaker-fencing
description: Enable DRBD9 quorum with automatic diskless tiebreakers so network partitions never cause split-brain corruption.
---
# DRBD9 Quorum, Auto-Tiebreaker & Split-Brain Prevention

## Operational Guidance
- Set DrbdOptions/Resource/quorum=majority and on-no-quorum=io-error with LINSTOR auto-tiebreaker enabled on 2-replica volumes so a third node holds a diskless tiebreaker vote instead of risking split-brain.
- Never configure after-sb-0pri=discard-younger-primary on stateful databases; freeze I/O on quorum loss and verify sync state via linstor resource list before manual resolution.
