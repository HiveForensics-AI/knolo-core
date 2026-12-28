---
name: frame-gap
description: Bound where a video frame stopped when one of the observers may have lost records.
---

# Follow one frame through a pipeline

A preview jumps from frame 4294967295 to frame 1. Was 0 missing at input?
Ask which stages **completed** frame 0 and which observers can rule it out.

Use one run, one stream and an identifier preserved from ingress through
decode to presentation acknowledgment. No interpolation, branching, ID
reuse or reordering within this three-frame window. A stage cannot finish a
frame its predecessor never received. Outside that contract, stop and ask
for a correlation trace. Never join two runs solely by sequence number.

## Collect a bracket

For each stage, record the run, the number of lost trace records in this
window (null when unknown), and the ordered IDs observed. Include the
immediate neighbors of the target using unsigned 32-bit arithmetic.
A loss count measures the recorder, which can also log unrelated events.
It says nothing by itself about the number of missing frames.

- An observed target proves passage under the model, even in a partial trace.
- An absent target is negative evidence only with both neighbors in the
  same run and a loss count of zero.
- Every other absence is unknown. A different run supplies no evidence.

## Narrow the handoff

Start with four possible last checkpoints, in order. The target may have
reached none of them, ingress only, decode or presentation. A sighting
removes earlier possibilities. A certified absence removes that stage
and every later one. Keep the survivors.

If two or more survive, recheck the middle separating checkpoint with a
complete trace. If none survive, inspect stream identity and the trace
contract before assigning blame. A single survivor bounds the handoff.
Hardware failure, scheduling delay and intentional discard still require
other evidence.

## Frame trail A

The decoder trace surrounds a missing ID. Both ingress and presentation
have complete brackets. Can the decoder log settle the question?

```json
{"case":"A","run":"r7","target":0,"ingress":["r7",0,[4294967295,0,1]],"decode":["r7",1,[4294967295,1]],"present":["r7",0,[4294967295,1]]}
```

## Frame trail B

The screen shows the same jump. Check whether the decoder actually
completed frame 0 before changing input settings.

```json
{"case":"B","run":"r7","target":0,"ingress":["r7",0,[4294967295,0,1]],"decode":["r7",0,[4294967295,0,1]],"present":["r7",0,[4294967295,1]]}
```

## Frame trail C

Even the ingress observer has a gap. Its count of lost trace records is
known independently of the video sequence.

```json
{"case":"C","run":"r7","target":0,"ingress":["r7",0,[4294967295,1]],"decode":["r7",0,[4294967295,1]],"present":["r7",0,[4294967295,1]]}
```

## Frame trail D

A decoder claims a completion that the receiver appears to exclude.
Check the model before using either observer to assign a cause.

```json
{"case":"D","run":"r7","target":0,"ingress":["r7",0,[4294967295,1]],"decode":["r7",0,[4294967295,0,1]],"present":["r7",0,[4294967295,1]]}
```

## Frame trail E

Only one presentation bracket comes from the current run. The two
upstream samples came from an earlier session on the same device.

```json
{"case":"E","run":"r7","target":0,"ingress":["r6",0,[4294967295,1]],"decode":["r6",0,[4294967295,0,1]],"present":["r7",0,[4294967295,1]]}
```

## Frame trail F

An ordinary sequence, partial upstream logs and a positive presentation
acknowledgment test the difference between missing records and missing work.

```json
{"case":"F","run":"r3","target":42,"ingress":["r3",null,[41,43]],"decode":["r3",0,[41]],"present":["r3",2,[42]]}
```

## Scope

These are synthetic observer records under Apache-2.0. A query receipt
checks the recorded retrieval. Validate the trace contract and reasoning
separately before acting on a diagnosis.
