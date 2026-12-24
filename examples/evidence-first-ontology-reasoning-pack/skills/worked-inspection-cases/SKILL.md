# Worked inspection cases (synthetic)

Four fully synthetic cases showing the ontology reasoning, evidence
sufficiency gate, and induction promotion gate skills working together. The
rule set below is fictional ("Example Rule Set ERS-1"), invented for this
pack. It is not a real safety code, and no conclusion here should be applied
to a real premises. The point is the mechanism: classification, derivation,
counting, withholding, and candidate registration, each with its reasoning
chain exposed.

## Fictional rule set ERS-1 (extract)

- `ERS-D1` (direct): a premises is graded `major` if every exit route is
  blocked or impassable.
- `ERS-D2` (direct): a premises with sleeping occupancy is graded `major`
  if the alarm system is non-operational.
- `ERS-C` (comprehensive): count distinct failed elements from a fixed list
  (exit signage, emergency lighting, extinguisher access, compartment door
  closers, alarm audibility, evacuation plan posted). Six or more distinct
  failed elements grade `major`; fewer grade `minor` unless a direct rule
  fired.
- `ERS-X1` (exception): a single exit route is acceptable for non-sleeping
  occupancy below 60 m². The exception lives in the applicability condition
  of the exit-count check, not in an operator override.

## Case A — judged major on observed facts

Facts: a 240 m² dormitory (sleeping occupancy). Inspector records: both exit
routes passable; alarm panel shows fault and sounders did not activate during
the test; emergency lighting failed on one corridor; one compartment door
closer broken.

Reasoning chain: classification `sleeping occupancy` from dormitory use →
`ERS-D2` applicable → required fact `alarmOperational = observed-false` →
`ERS-D2` fires → grade `major`. Comprehensive count (2) is reported but does
not decide. The same facts judged tomorrow produce the identical chain.

## Case B — withheld: generic wording is not evidence

Facts: a report on a small clinic states only "fire facilities were not
maintained as required and management was lax." No system is named, no test
result recorded, occupancy details absent.

Reasoning chain: classification cannot complete (sleeping or not is unknown)
→ applicable rules cannot be selected with confidence → outcome `withheld`.
Missing facts, phrased for the inspector: Does the premises have sleeping
occupancy? Which named systems were tested, and what was each test result?
Are all exit routes passable end to end? Note what the gate refuses to do:
it does not translate "not maintained" into `alarmOperational = false`, and
it does not clear the premises either. Generic wording maps to `unknown`,
and `unknown` withholds.

## Case C — exception boundary, decided at the derivation layer

Facts: a 45 m² ground-floor retail unit, non-sleeping, one exit route,
passable; signage and posted evacuation plan missing; all other listed
elements pass.

Reasoning chain: classification `non-sleeping, 45 m²` → `ERS-X1` applies, so
the single exit is acceptable and `ERS-D1` does not fire (the route is
passable) → comprehensive count is 2 of 6 → grade `minor` with two
remediation items. A model judging by overall impression might call a
single-exit shop "obviously major" or, on another run, wave it through
entirely. The ontology encodes the exception once, in the derivation layer,
and applies it identically every time. Change one fact — area 75 m² — and
the exception stops applying; the chain shows exactly which fact flipped
the outcome.

## Case D — a concept the ontology cannot name

Facts: across nine independent inspections of small logistics depots,
inspectors repeatedly report "battery charging room: thermal-runaway venting
blocked by stored pallets." ERS-1 has no class for battery charging rooms
and no element for venting obstruction. Each case is judged on its other
facts; the venting finding is recorded as an unmapped fact.

Induction record: candidate concept `BatteryChargingRoom` with relation
`hasVentingPath`; support 9 independent cases; counterexamples 0 so far;
restatement check: not a restatement of any ERS-1 element. The candidate
enters the registry, shadow-runs against new inspections, and waits for an
expert to promote it. Until promotion, it changes no grade — but it is
counted, visible, and impossible to lose. That is the difference between a
system that grows knowledge and a pile of anecdotes in a drawer.
