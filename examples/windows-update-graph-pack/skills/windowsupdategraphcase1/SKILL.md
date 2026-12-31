---
name: windowsupdategraphcase1
description: Fictional Windows Update dependency review | Wrong dependency order
---

# windowsupdategraphcase1 | Wrong dependency order

Only Oak7 is in scope. End date inclusive. Validate the catalog for cycles. Each prerequisite must already be present or have an explicit one-hop replacement. The target must be covered at the end. Paper exercise only.

Synthetic classroom record. No operational guidance.

Record: {"id":"windowsupdategraphcase1","revision":"r1","scenario":"Wrong dependency order","build":"Oak7","asOf":"2027-01-15","end":"2027-01-31","installed":[],"plan":["KB-FIC-B","KB-FIC-A","KB-FIC-C"],"target":"KB-FIC-C","catalog":{"KB-FIC-A":[],"KB-FIC-B":["KB-FIC-A"],"KB-FIC-C":["KB-FIC-B"],"KB-FIC-D":["KB-FIC-A"]},"supersedes":{"KB-FIC-D":["KB-FIC-B"]}}
