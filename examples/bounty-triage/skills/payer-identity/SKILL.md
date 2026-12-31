# Payer identity

## Rule

When a task offers money, check who offers it:

- account age (newer than 30 days is a caution),
- repositories, followers and prior activity,
- whether the account has paid before (merged pull requests, payout records).

A two-week-old account with zero repositories and zero followers that posts a one-shot "Bounty Proposal" is a red flag. If the account has no history, expect no payment; skip unless the platform holds the funds.

## Field note, 31 December 2026

A GitHub search for "Bounty Proposal" in the title, created after 20 December 2026, returned 648 issues from many authors. The author of three top hits had been created on 15 December 2026, with 0 repositories and 0 followers. All three issues had 0 comments.

## Why

Payment claims from strangers are cheap. Account history is the cheapest signal that a stranger is real.
