# The shortest phrase with whole frames

One cycle at some tempos needs a fraction of a frame. A file can only hold whole frames, so every export of that single loop is slightly wrong.

## What people notice

The exported loop length is rounded, and the rounding error returns on every repeat. A single pass sounds fine. Copying the same loop many times does not remove the error.

Quick check: calculate sample rate × 60 × beats / BPM. Anything after the decimal point means one cycle cannot be exact. Many programs call a frame a sample.

## Tell it apart

- Is the result a whole number at every rate you need? One cycle is enough and this card is not needed.
- Is there a fraction at one rate or more? Yes fits this card.
- Do two finished files have different lengths in seconds? Read `one-frame-drift` first.

## Check

1. Multiply sample rate × 60 × beats per cycle. Put the result over the BPM as a fraction.
2. Reduce the fraction. Divide the top and the bottom by the largest number that divides both.
3. Read the bottom number. It is the fewest repeats that give whole frames at this rate.
4. Do the same for the second rate.
5. Find the smallest number that both bottom numbers divide. That is the shortest phrase for both rates.

If the BPM has decimals, first multiply the top and the bottom by 10 or 100 until both are whole.

## Worked case

Take 123 BPM and four beats.

- 48,000 Hz: 11,520,000 / 123 is about 93,658.54 frames. Dividing both numbers by 3 gives 3,840,000 / 41.
- 44,100 Hz: 10,584,000 / 123 is about 86,048.78 frames. Dividing both numbers by 3 gives 3,528,000 / 41.

Both bottom numbers are 41, and nothing smaller works. The shortest shared phrase is 41 cycles, exactly 80 seconds. Rendered again from the original project it has 3,840,000 frames at 48,000 Hz and 3,528,000 frames at 44,100 Hz.

## Why joining a rounded loop fails

The nearest single loops have 93,659 and 86,049 frames. Joined 41 times they make 3,840,019 and 3,528,009 frames. That is 19 frames or 0.396 ms too long at 48,000 Hz, and 9 frames or 0.204 ms too long at 44,100 Hz. The error returns with every phrase, and the two files no longer match.

## Other tempos

The answer 41 belongs to 123 BPM. Calculate again for each tempo, beat count and rate.

| Tempo and beats | Repeats at 48,000 Hz | Repeats at 44,100 Hz | Repeats for both | Phrase length |
| --- | --- | --- | --- | --- |
| 120 BPM, 4 beats | 1 | 1 | 1 | 2 seconds |
| 128 BPM, 4 beats | 1 | 2 | 2 | 3.75 seconds |
| 140 BPM, 4 beats | 7 | 1 | 7 | 12 seconds |
| 224 BPM, 3 beats | 7 | 2 | 14 | 11.25 seconds |

The last row shows that the larger of the two numbers is not always enough.

## Next action

Set the render range in the original project to the whole phrase. Render once per sample rate. Read the frame count of each exported file and compare it with the calculation.

## Boundary

This assumes a constant tempo and a phrase that starts on a frame. It gives a length. It does not show that the join sounds smooth, or how a game engine that resamples will behave.
