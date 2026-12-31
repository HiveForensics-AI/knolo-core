---
name: biossteppingcase1
description: Synthetic BIOS and CPU stepping matrix | Earlier despite lexical ordering
---

# biossteppingcase1 | Earlier despite lexical ordering

For Birch and Otter, support tuples are board revision, CPU stepping and minimum version. Use the explicit oldest-first order. Reject withdrawn builds. Hold if the tuple or installed version is unlisted.

Synthetic classroom record. No operational guidance.

Record: {"id":"biossteppingcase1","revision":"r1","scenario":"Earlier despite lexical ordering","board":"Birch","revisionCode":"B","cpu":"Otter","stepping":"S2","installed":"1.9","order":["1.8","1.9","1.10","1.11","1.12"],"withdrawn":["1.11"],"support":[["A","S2","1.12"],["B","S1","1.9"],["B","S2","1.10"]]}
