# Induction promotion gate: grow knowledge without corrupting it

Reasoning uses knowledge. Induction grows it. Use this skill when cases,
failures, or expert corrections suggest the ontology is missing a concept or
a rule. Induction is where evidence-first systems either compound in value
or quietly rot: a candidate learned from data must never change active
judgments until it has been validated and promoted through an explicit gate.

## Where candidates come from

- **Repeated unmapped facts.** Inspectors keep reporting something the
  ontology has no class for — a new equipment type, a new failure mode, a
  new occupancy pattern. Count occurrences; a concept that appears once is
  an anecdote, a concept that appears in many independent cases is a gap.
- **Withheld judgments.** Cases stuck at the evidence sufficiency gate on
  the same missing fact suggest the ontology demands a fact the domain does
  not collect, or lacks the class that would make the fact meaningful.
- **Disagreements.** Cases where the engine's conclusion differs from expert
  labels, in either direction. Each disagreement is classified: extraction
  error, applicability error, missing concept, missing rule, stale rule, or
  label error. Only some of these should change the ontology.
- **Expert corrections.** The highest-value source, and the easiest to
  overfit. One expert's correction on one case is a candidate, not a rule.

## Score a candidate before believing it

For each candidate concept or rule, record:

- **Support**: how many independent cases exhibit the pattern.
- **Counterexamples**: how many cases exhibit the pattern but the proposed
  conclusion would be wrong. A candidate with support 18 and counterexamples
  0 is interesting; support 18 and counterexamples 9 is a coin flip wearing a
  lab coat.
- **Restatement check**: does the candidate merely restate an existing rule
  in new words? Mined candidates very often do. Restatements are evidence
  the existing rule is load-bearing, not new knowledge. Say so plainly.
- **Blast radius**: which historical judgments would change if this candidate
  were active? Re-run the labelled case set with the candidate in shadow
  mode and diff every conclusion.

## Shadow-run, then promote through the gate

1. **Candidate state.** The candidate exists in a registry with its evidence
   record. It affects nothing.
2. **Shadow state.** The candidate is evaluated on live and historical cases
   and its would-be conclusions are logged beside the active ones. Shadow
   running measures agreement, disagreement, and drift over time without
   risking a single real judgment.
3. **Preliminary promotion.** An accountable reviewer (a domain expert, not
   the mining algorithm and not the model that proposed the candidate)
   examines the evidence record and may promote the candidate to a marked
   preliminary state: visible in the ontology, labelled with its provenance,
   still excluded from deciding outcomes.
4. **Full promotion.** Only after preliminary behaviour is confirmed on fresh
   cases does the candidate join the active rule set, with a version bump, a
   changelog entry, and re-validation of the labelled set.

At every state, provenance travels with the concept: where it came from,
which cases support it, who promoted it, and when. A concept whose origin
cannot be stated does not get promoted.

## Honest limits

Induction machinery proves a mechanism, not discovery. Mining patterns from
cases the ontology already explains mostly rediscovers existing rules.
Genuinely new knowledge usually arrives as repeated facts about things the
ontology cannot yet name — which is why unmapped-fact counting matters more
than clever mining. Report induction results with that honesty: "the loop
ran end to end and promoted one concept" is a stronger claim than "the
system learns", and it has the advantage of being checkable.
