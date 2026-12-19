# Liveness Verification Before Build

## Rule

An issue is a live bounty only if the issue is open AND the bounty deadline is in the future. Many feeds subtract a daily decay from the reward, so stale listings overstate value. Stale feeds routinely list closed issues: one measured 532k-sat aggregate feed turned out 9 of 12 closed at inspection time.

## Checklist (run before any build)

1. Fetch the issue through the API and confirm `state == open`.
2. Confirm the reward claim, deadline, and decay schedule are still active on the bounty page.
3. Count existing claimants in the comment thread; a bounty with many open PRs may already be resolved or contested.
4. Compare reward to repository activity: a large reward on a dormant repo is a red flag, not an opportunity.
5. Re-verify immediately before submitting: a bounty claimed minutes ago can close while you build.

## Failure mode to avoid

Investing build time in a dead bounty is the single most common waste in bounty hunting. Verification costs seconds; a build costs hours. Always verify first, build second.
