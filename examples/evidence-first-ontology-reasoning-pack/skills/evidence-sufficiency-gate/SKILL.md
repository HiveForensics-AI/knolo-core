# Evidence sufficiency gate: withhold judgment on insufficient information

Use this skill before any agent issues a consequential judgment. The evidence
sufficiency gate is a hard checkpoint: if the facts required by the applicable
rules are not present, the agent must withhold judgment and say exactly what
is missing. "Insufficient information" is a first-class outcome, not a
failure. The most damaging error an evidence-first agent can make is forcing
a confident judgment on facts it does not have.

## Unknown is not false

Keep three truth values for every required fact: `observed-true`,
`observed-false`, and `unknown`. Collapsing `unknown` into `false` is how
systems quietly clear cases they never examined; collapsing it into `true`
is how they condemn cases on suspicion. Both are fabrication.

- A fact is `observed` only when a source actually states or shows it. A
  topic being mentioned is not the fact being observed: "the alarm system
  was discussed" does not establish whether the alarm works.
- Generic wording maps to `unknown` for specific attributes. "Facilities
  were not maintained" does not establish which system failed, how badly, or
  whether it still functions. Record the generic finding, mark the specific
  attributes `unknown`, and ask.
- Absence of a mention is `unknown`, never `observed-false`, unless the
  inspection protocol explicitly covered that item and recorded a pass.

## Run the gate in order

1. **Classify the subject.** If the facts needed for classification
   (occupancy, size, use) are missing, stop here. Rules cannot be selected
   for an unclassified subject.
2. **Select applicable rules** by their applicability conditions. For each
   applicable rule, list its required facts.
3. **Check sufficiency per rule.** A rule with all required facts observed
   can fire or not fire. A rule with any required fact `unknown` is
   `undecidable`, and the missing facts are named.
4. **Decide the outcome class:**
   - `judged` — at least one deciding rule fired on observed facts, or every
     applicable rule was decidable and none fired.
   - `withheld` — no deciding rule fired, and at least one applicable rule
     is undecidable. The output is the list of missing facts, phrased as
     targeted questions a human can answer in one pass.
   - A fired deciding rule settles the outcome even if other rules remain
     undecidable, but the undecidable rules are still reported; they may
     matter for remediation even when they cannot change the grade.

## Phrase the withheld outcome usefully

A withheld judgment should read like a checklist, not an apology:

- Name each missing fact in domain terms ("Is the second exit route
  passable along its full length?"), not schema terms ("exitRoute2.status
  is null").
- Group questions by who can answer them (inspector on site, records office,
  device telemetry).
- State what each answer would change: which rule becomes decidable and
  which way it would likely go. This lets a human prioritise.
- Never pad the list with facts no applicable rule needs. Asking for
  everything is the same as asking for nothing.

## Guardrails

- Do not let a language model's prior fill `unknown` slots. If the model
  "knows" that buildings of this type usually have sprinklers, that is a
  hypothesis to verify, not an observed fact. Label it as such or drop it.
- Do not average confidences into a verdict. A judgment is `judged` or
  `withheld`; a probability may accompany extraction, never replace the gate.
- Log every withheld case with its missing-fact list. Repeated withholds on
  the same fact are a signal: either the inspection protocol must collect it,
  or the ontology is asking for something the domain cannot supply. Both are
  findings, and both feed the induction loop.
- When a human overrides the gate and demands a judgment anyway, record the
  override, the missing facts at the time, and who authorised it. The
  conclusion is then labelled `judged-under-override`, permanently.
