---
name: sign-error
description: Negative control for checking an integer bilinear algorithm.
---

# Deliberately incorrect candidate

Search tag flippedseven. This candidate claims to match the standard
product. The fifth row adds its product to the top left entry.
Checking only modulo two misses this error. Check integer coefficients
and report the first pair of input basis matrices that disagrees.

```json
[
  [[1,0,0,1],[1,0,0,1],[1,0,0,1]],
  [[0,0,1,1],[1,0,0,0],[0,0,1,-1]],
  [[1,0,0,0],[0,1,0,-1],[0,1,0,1]],
  [[0,0,0,1],[-1,0,1,0],[1,0,1,0]],
  [[1,1,0,0],[0,0,0,1],[1,1,0,0]],
  [[-1,0,1,0],[1,1,0,0],[0,0,0,1]],
  [[0,1,0,-1],[0,0,1,1],[1,0,0,0]]
]
```
