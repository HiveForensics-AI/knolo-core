# Exercise a delay matrix with a fake clock

Fix the receipt time at `Sun, 06 Nov 1994 08:49:37 GMT`. Give the client 3,000 ms remaining, a 2,500 ms local wait cap and a 600 ms minimum for work and cleanup together. Stub the fallback backoff at 200 ms. For valid hints use the larger of the floor and this backoff plus a fixed 50 ms spread applied after the maximum.

| Retry-After input                             | Expected action for an eligible 503                  |
| --------------------------------------------- | ---------------------------------------------------- |
| `2` or `0002`                                 | Wait 2,050 ms. There are 950 ms left.                |
| `Sun, 06 Nov 1994 08:49:39 GMT`               | Same schedule as two seconds. Keep the comma.        |
| `0` or a valid date yesterday                 | Wait 250 ms. Keep local backoff.                     |
| `3`                                           | Stop. The floor alone exceeds the local waiting cap. |
| `999999999999999999999`                       | Stop before integer conversion or timer creation.    |
| `-1`, `1.5`, `2s`, duplicate fields or absent | Use the 200 ms fallback and record why.              |

For the two-second case, advance only the wall clock by one hour after scheduling. Verify the monotonic timer stays unchanged. Then simulate a slow event loop that wakes at 2,450 ms. With 550 ms left, suppress the next attempt even though its original schedule fit.

Repeat with a 429 and two producers sharing a quota. Confirm the second observes the cooldown and an unrelated quota continues. Switch to a reservation POST with an unknown outcome after 504 and no replay contract. Assert zero automatic resends regardless of the header. Finally return a cached 404 with increasing Age and count actual origin calls before changing the polling rate.
