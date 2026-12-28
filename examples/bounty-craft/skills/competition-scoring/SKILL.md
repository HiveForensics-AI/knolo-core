# Competition Scoring and the Red Ocean Rule

## Red ocean rule

Bounties above 50,000 sats on major repositories attract 7+ claimants plus AI coding assistants, and their PRs queue for maintainer attention for days. The effective probability of winning such a bounty drops faster than the reward grows. Prefer fresh, low-competition issues: created within 14 days, under 3 comments, reward proportionate to repository activity.

## Score

score = reward x liveness x (1 / claimants) x (1 / median-merge-hours)

- reward: current value after daily decay, not the listed maximum.
- liveness: 1.0 for a fresh active issue, decaying with age and inactivity.
- claimants: count of contributors announcing a claim in the thread.
- median-merge-hours: venue latency from the venue-latency tier table.

## Practical filtering

1. Count claimants by scanning comments for claim announcements; more than 3 claimants means a red ocean.
2. Prefer an unclaimed fresh 5,000-sat issue over a contested 50,000-sat issue.
3. When several issues share one feature request across platform repos (android/web/iOS), the least-claimed platform is the entry point.
