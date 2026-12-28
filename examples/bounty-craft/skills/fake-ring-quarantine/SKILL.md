# Fake Bounty Ring Quarantine

## Pattern

Coordinated fake bounty rings post issues titled like `[BOUNTY $XXX]` that cross-post the same reward to multiple personal "board" repositories. Measured example: 13 of 15 fresh findings in one scan belonged to such a ring and were quarantined.

## Quarantine signals (any two = quarantine)

1. Personal repository with zero stars, zero forks, created within days.
2. Duplicate cross-posts of the same bounty text across different repositories.
3. `[BOUNTY $XXX]` title style with reward far above what the repository activity justifies.
4. No payment history, no maintainer identity, no linked organization.
5. "Claims" that only redirect to other boards instead of a real payout path.

## Response

Quarantined items are logged with the quarantine reason and skipped; they are never worked. Before building for any bounty that barely passes checks, verify the organization, repository age, and payment history. A missed fake bounty costs nothing; a worked fake bounty costs the whole build.
