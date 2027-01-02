# One endpoint hides the problem

The two layers coincide at the final boundary but sound wrong along the way.

## What people notice

The loops line up at the end but not at the start or in the middle. The gap is zero only at the last boundary, so a test of that one point passes. Keep playing and the gap opens again on the other side.

Quick check: measure the first, a middle and the last repeat, never just one.

## Tell it apart

- Is the gap zero at one repeat and not at the others? Yes fits this card.
- Is it the same size at all three? Read `fixed-start-delay`.
- Is it zero at the start and larger later? Read `one-frame-drift`.

## Check

Use the full offset equation. The signed gap B minus A is startB / hzB − startA / hzA + N × (framesB / hzB − framesA / hzA) in seconds. Positive means B is later.

## Worked case

At 48,000 Hz A has 96,000 frames, B has 95,999. B begins 1,200 frames late. The gap is +25 ms at the start, +12.5 ms at cycle 600 and zero at cycle 1,200. By cycle 2,400 B leads by 25 ms.

## Next action

Compare the slope and the intercept separately. Match the periods first, align the triggers next, and check more than one boundary in the exported render.

## Boundary

An isolated crossing gives no evidence of long-term alignment. The gap here uses equal cycle indices, not the nearest beat modulo one cycle.

