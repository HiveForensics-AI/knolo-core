# Board throughput

## Rule

A bounty board is a review pipeline; measure its throughput before you feed it:

- count merged pull requests (`is:merged`) and open pull requests,
- if merged = 0 and open is in the thousands, the board does not merge: skip it,
- if merged > 0, read the ratio. Thousands of open pull requests against a few hundred merged means deep congestion; enter only when the task is unclaimed or the board has a fast lane.

## Worked example, 31 December 2026

- claude-builders-bounty: 1,343 forks, 3,555 open issues, 3,531 open pull requests, 0 merged pull requests. The ten most recent closed pulls were closed unmerged. Decision: skip.
- HiveForensics-AI/knolo-core: 1,124 merged pull requests, 3,736 open pull requests, merges landing through 30 December 2026. Decision: real pipeline, high congestion; enter only with quality work.

## Why

An open pull request is a queue position, not progress.
