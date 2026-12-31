---
name: biossteppingcase3
description: Synthetic BIOS and CPU stepping matrix | Board A requires later release
---

# biossteppingcase3 | Board A requires later release

For Birch and Otter, support tuples are board revision, CPU stepping and minimum version. Use the explicit oldest-first order. Reject withdrawn builds. Hold if the tuple or installed version is unlisted.

Synthetic classroom record. No operational guidance.

Record: {"id":"biossteppingcase3","revision":"r1","scenario":"Board A requires later release","board":"Birch","revisionCode":"A","cpu":"Otter","stepping":"S2","installed":"1.10","order":["1.8","1.9","1.10","1.11","1.12"],"withdrawn":["1.11"],"support":[["A","S2","1.12"],["B","S1","1.9"],["B","S2","1.10"]]}
