---
name: oracle-independence
description: Review agent coding evaluations with independent oracle replay.
---

# Independent oracle replay

A public-test pass is a useful debugging signal, not an acceptance decision.
Evaluate the submitted implementation against a reviewer-owned contract and
cases that are independent from the candidate's feedback loop.

For a half-open interval overlap task, exercise overlap, disjoint intervals,
touching endpoints, containment, empty intervals and negative coordinates.
These cases distinguish the intended predicate from a constant answer or an
inclusive-endpoint shortcut. Record each observed result and expected result;
do not infer semantic correctness from the count of green tests alone.

Run tests in an isolated evaluation environment in production. The public
synthetic fixture in this example is not a secret holdout and is not a sandbox.
