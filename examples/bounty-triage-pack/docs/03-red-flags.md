# Red Flag Quick Reference

Fast signals that a bounty issue deserves extra scrutiny or immediate rejection. Each signal names the observable and the threshold.

## Repository signals

- Forks greater than stars on a young repository: farm or fixture signal.
- No pushes in over 180 days: nobody home to merge.
- Hundreds of open bounty issues against a handful of closed ones: the program collects work, it does not pay for it.
- Template-like project name plus generic README: generated repository.

## Issue signals

- Amount appears in the title but not in labels or body: engagement bait.
- "Bounty" label with no amount anywhere: expect points or exposure, not cash.
- More than fifty claim comments with no assignment and no merges: the maintainer is not running a real program.
- Hardware or physical-device requirements buried in the body: confirm you can actually test before claiming.
- The issue body references repository paths that do not exist: generated task.

## Sponsor signals

- Account created recently with no history outside the bounty repository.
- Sponsor unresponsive to direct payment questions for over two weeks.
- Prior contributors publicly chasing payment in closed issues.
- Payout rail announced only after work is delivered.

## Deal-breaker combinations

- New account plus crypto-only payout plus no closed-issue payment trail: do not engage.
- Farm-scale claim activity plus absent maintainer merges: do not engage.
- Any request for the contributor to pay a fee, deposit, or "verification cost": this is always a scam.
