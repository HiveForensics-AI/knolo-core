---
name: strassen
description: Verify a seven-product matrix multiplication scheme before composing it.
---

# Strassen coefficient check

Search tag exactseven. Read each row as three linear forms [left, right,
output] in row-major order 00, 01, 10, 11. Multiply the first two dot
products and distribute into the four output entries with the last vector.
Sum over all seven rows.

```json
[
  [[1,0,0,1],[1,0,0,1],[1,0,0,1]],
  [[0,0,1,1],[1,0,0,0],[0,0,1,-1]],
  [[1,0,0,0],[0,1,0,-1],[0,1,0,1]],
  [[0,0,0,1],[-1,0,1,0],[1,0,1,0]],
  [[1,1,0,0],[0,0,0,1],[-1,1,0,0]],
  [[-1,0,1,0],[1,1,0,0],[0,0,0,1]],
  [[0,1,0,-1],[0,0,1,1],[1,0,0,0]]
]
```

For input basis matrices E(i,j) and E(k,l), expect E(i,l) when j=k
and zero otherwise. Bilinearity extends the check to arbitrary matrices.
To double the size, replace every scalar product by the same scheme on
blocks. Preserve the left and right operand order.
