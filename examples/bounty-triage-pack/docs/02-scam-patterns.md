# Scam and Failure Pattern Library

Recurring patterns observed across open-source bounty programs. Each entry lists the signature, the mechanism, and the correct response.

## Pattern: mass-assignment farm

Signature: a repository with many bounty-labeled issues, each attracting dozens of near-identical claim comments and drive-by pull requests, with zero or near-zero maintainer merges.
Mechanism: the program harvests free labor or traffic; nobody is paid because nobody is merged.
Response: count claims versus merges. If claims exceed merges by an order of magnitude, walk away.

## Pattern: generated sandbox fixture

Signature: issue text mentions "sandbox", "fixture", or "testing an automated workflow"; the repository name contains words like livefire or e2e-verify; several repositories carry the same text.
Mechanism: the "bounty" is bait for testing someone's automation pipeline; no payment was ever intended.
Response: search for the same text across repositories. Duplicates confirm the pattern; do not engage.

## Pattern: merged but never paid

Signature: a closed bounty issue where the assigned contributor's pull request was merged, followed by weeks of unpaid-status questions and sponsor silence.
Mechanism: the sponsor treats payment as optional once the code is in.
Response: this is the single most important check. Always read closed bounty issues for payment confirmation before starting work.

## Pattern: dead repository with live bounty

Signature: open bounty issues but no code pushes for six months or more.
Mechanism: abandoned project; even a perfect pull request has nobody to merge it.
Response: check the last push date. No recent pushes, no work.

## Pattern: crypto-only payout with shifting terms

Signature: payment offered only in tokens or to wallet addresses, with terms that change after delivery.
Mechanism: irreversible rails plus moving goalposts make disputes unwinnable.
Response: if crypto-only rails are unacceptable, decline at triage time. Never negotiate rails after delivery.

## Pattern: scope inflation after claim

Signature: after a contributor claims a task, the sponsor adds requirements not in the original issue.
Mechanism: moving target keeps the work "incomplete" and the bounty unpaid.
Response: quote the original issue scope in the claim comment; treat post-claim additions as a new negotiation.
