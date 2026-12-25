# Differential conformance

The fixtures in this directory's siblings lock known inputs. This run looks for
unknown ones. It generates inputs from a seed, gives the same bytes to the
TypeScript, Rust and Python runtimes, and reports every input on which they
disagree.

```bash
npm ci
npm run build --workspace @knolo/core
node conformance/differential/run.mjs --seed 1 --cases 500
```

It needs Node, Cargo and Python 3. Set `PYTHON` to choose the interpreter. The
Python package runs from `packages/core-python/src`, so nothing is installed.

## What it compares

| Family  | Input                                                       | Compared output                                  |
| ------- | ----------------------------------------------------------- | ------------------------------------------------ |
| `image` | V5 images with one or two broken rules, and VQF-1 envelopes | Roots, active superblock, objects and events     |
| `query` | An image and a V5 EQL expression                            | Plan root, result root and hits                  |
| `kar`   | An image, a sidecar, a proposition and a plan               | Evaluation, `karRoot`, dossier manifest and text |
| `kite`  | A KITE world                                                | Verdict, witness, counts and `invarianceRoot`    |

Every digest in a generated image is computed from the bytes that are written,
so a broken rule is reached instead of being hidden by a digest mismatch.

Runtimes have to agree on whether an input is accepted. For accepted inputs the
output has to be equal, with JSON integers compared digit by digit. Error
messages may differ. KAR error codes may not, because they are part of its
contract. A crash is always reported. `JOIN` and `ORDER BY` are not part of the
Rust V5 query profile, so those queries run in TypeScript and Python only.

A divergence says that the runtimes differ. It does not say which one is right.
Check the KIP or the TypeScript behavior before changing a runtime.

## Options

| Option                  | Meaning                                                     |
| ----------------------- | ----------------------------------------------------------- |
| `--seed N`              | Selects the cases. The same seed gives the same cases.      |
| `--cases N`             | Cases for each family. The default is 500.                  |
| `--family a,b`          | Runs only these families.                                   |
| `--only N`              | Replays one case. Use it with the reported seed and family. |
| `--dump`                | Prints the full input of each reported case.                |
| `--show N`              | How many examples to print. The default is 5.               |
| `--runtimes a,b`        | Compares only these runtimes.                               |
| `--baseline FILE`       | Reports only cases that are not in the file.                |
| `--write-baseline FILE` | Writes the cases that diverge in this run.                  |

The run groups the cases by family and outcome. In a group, `output A` and
`output B` are different outputs. The exit code is 1 when a case is reported.

## Baseline

`known-divergences.json` lists the cases of seed 1 that diverge today. This
command fails only when another case starts to diverge:

```bash
node conformance/differential/run.mjs --seed 1 --cases 500 \
  --baseline conformance/differential/known-divergences.json
```

After a fix, the run prints how many listed cases agree now. Write the baseline
again to keep them from coming back. Write it again after a change to a
generator too, because that changes the cases.

A listed case can hide a second problem in the same case, so the list should
only get shorter. It is not a list of accepted behavior.

## Tests

`packages/core/test/differential-conformance.test.mjs` checks the generators and
the comparison. It runs with the core suite and needs neither Cargo nor Python.
