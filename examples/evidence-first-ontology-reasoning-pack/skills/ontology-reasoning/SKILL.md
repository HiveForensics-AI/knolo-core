# Ontology reasoning for evidence-first agents

Use this skill when an agent must reach a determinate conclusion from domain
knowledge — a classification, a grade, an eligibility decision, a compliance
judgment — and the conclusion has to be reproducible and auditable, not just
plausible. The core idea: reasoning uses knowledge; it does not invent it.
A language model may extract facts from messy input, but the judgment itself
should be derived by explicit rules over an explicit ontology, so the same
facts always produce the same conclusion and every step can be replayed.

## Model the domain before you judge it

Define the ontology first, in writing, with stable identifiers:

- **Classes** for the things the domain talks about (for example `Premises`,
  `OccupancyType`, `FireCompartment`, `ExitRoute`, `AlarmSystem`,
  `InspectionFinding`). Give each class a one-sentence definition and say
  what would _not_ belong to it.
- **Relations** between classes (`hasOccupancy`, `containsCompartment`,
  `servedByExit`, `observedIn`), each with a domain, a range, and a
  cardinality if one applies.
- **Attributes** with types and units (`floorAreaM2`, `exitCount`,
  `alarmOperational`). Never store a derived value as if it were observed;
  mark derived attributes and record the derivation.
- **Applicability conditions** on every rule: which classes, occupancies,
  sizes, or contexts the rule applies to, and which it explicitly does not.
  Most silent errors in rule systems are applicability errors, not arithmetic
  errors.

Keep identifiers versioned (`ONT-001`, `RULE-014`) so a conclusion can cite
the exact concept and rule versions that produced it.

## Separate extraction from judgment

1. **Extraction** turns unstructured input (a patrol note, a form, a photo
   caption) into structured facts mapped to ontology classes and attributes.
   Extraction may be probabilistic; every extracted fact keeps its source
   span and a confidence marker.
2. **Judgment** is deterministic. Given the structured facts, rules fire or
   do not fire. No sampling, no temperature, no "overall impression". If the
   same facts are judged twice, the conclusion and the reasoning chain are
   byte-identical.
3. **Explanation** is generated from the reasoning chain, not free-written.
   The chain lists: facts used, classification steps, derived parameters,
   rules fired, rules considered but not applicable (with the reason), and
   exclusions checked.

When a model is asked to judge directly, it can match a rule engine on a
single run and still drift on exceptions and boundary cases on the next run.
Determinism is not a performance claim; it is an audit claim.

## Classification and parameter derivation

Many domain rules depend on parameters that are themselves derived:

- Classify the subject first (occupancy type, size band, risk tier) using
  explicit classification rules, and record which facts drove the class.
- Derive parameters from the class (for example, a limit that doubles when a
  protective system is present, or a threshold that changes with building
  height). Derived parameters must be recomputed when their inputs change,
  never cached as facts.
- Check exceptions at the derivation layer, where they belong. An exception
  ("a single exit is acceptable below area X for occupancy Y") is part of the
  rule's applicability, not a post-hoc override an operator applies by feel.

## Counting rules without double-counting

Where a judgment depends on counting findings against a threshold:

- Count distinct ontology elements, not mentions. The same failed system
  reported in three sentences is one element.
- Keep direct elements (any one of which decides the outcome) separate from
  comprehensive elements (which decide only in aggregate). Never let a pile
  of minor findings silently substitute for a direct element, and never relax
  an aggregate threshold because the case "feels" severe.
- Report the count, the threshold, and the element list. A conclusion that
  hides its count cannot be reviewed.

## What this skill does not do

An ontology does not make wrong rules right, and it does not prove accuracy
against the real world. It proves that conclusions follow from stated
knowledge, that gaps are visible, and that changes are traceable. Accuracy
still needs labelled cases, expert review, and honest error accounting —
including cases where the ontology loses to a simpler baseline. Report those;
they are where the ontology needs to grow. See the induction promotion gate
skill for how it grows without corrupting what already works.
