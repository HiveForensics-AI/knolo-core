# Which agent outputs need a second look?

Two out of four checks find evidence before the update. Two out of four
still find evidence afterward. Reusing the old summary would miss a lost
glossary entry and two replaced citations.

This example lets a shell-capable agent or a pandas notebook compare two
pinned V5 images. It runs each distinct EQL expression once per snapshot
through the [Knolo Python runtime](../../packages/core-python/README.md).
It traces each change to the tasks that depend on it. The [agent skill](./SKILL.md)
describes how to interpret the resulting JSON without executing any tasks.

## Run it

From the repository root, use Python 3.12 with pandas 3.0.2, the combination
tested here. If needed, install pandas in a virtual environment with
`python3 -m pip install pandas==3.0.2`. No model, network or API key is used
during the review or tests.

```sh
export PYTHONPATH="$PWD/packages/core-python/src"
example=examples/pandas-retrieval-diff
python3 -B "$example/smoke.py"
python3 -B "$example/demo.py"
python3 -B "$example/review.py" \
  conformance/v5/migrated-legacy-v3.fixture.base64 \
  conformance/v5/migrated-v4-claims-agents.fixture.base64 \
  "$example/plan.json"
```

The two [V5 fixtures](../../conformance/v5/README.md) contain different
example data. They stand in for a baseline and a candidate. This exercise
does not measure the quality of a migration.

| Check | Before | After | What to review |
| --- | ---: | ---: | --- |
| glossary | 1 | 0 | Lost the only match for gamma |
| citations | 2 | 2 | Both beta object IDs changed |
| tools | 0 | 1 | New agent data is available |
| footnotes | 0 | 0 | An existing gap remains |

The report names five distinct tasks to recheck, with eight paths explaining
why. For example, the glossary and citations both feed the summary, which
feeds review. The tools check also feeds review directly. The appendix has
no newly changed input, but footnotes remain unsupported.

## Supply your own inputs

Use two raw V5 files or files ending in `.base64`. Copy [plan.json](./plan.json)
and supply each expected SHA-256 (lowercase hex of the decoded file bytes)
and state root from an independently trusted source. Replace `checks` with
task names and V5 EQL expressions starting with `FROM `. Replace `edges` with
upstream-to-downstream links, or an empty list. Names are case sensitive.
Leading and trailing whitespace are rejected. A task may have several checks.
Repeating a JSON field inside one object is an error, so a second `edges`
field cannot silently replace the first.

For a notebook, import `compare`, `Snapshot` and `affected` from
[retrieval_diff.py](./retrieval_diff.py) in the example directory.
Pass a Series of EQL expressions indexed by task name to `compare` along
with two snapshots. Pass the returned frame and a DataFrame with
`upstream` and `downstream` columns to `affected`. The [demo](./demo.py)
shows both calls.

- `checks` preserves every input row in order, even for duplicate names or
  no matches. It includes the plan, state and result roots and ordered
  pairs of primary ID and supporting JOIN IDs. The text of the queries
  and retrieved objects stays out of the JSON. Treat IDs and task names
  as potentially sensitive.
- `recheck` includes sources with gained, lost or changed results and their
  downstream tasks. `causes` keeps one shortest path per source row and
  destination, breaking ties by edge order. Cycles terminate. The order
  of this list does not define a schedule.
- `uncovered_rows` lists zero-based checks with no current hits, including
  persistent gaps. A successful process exit means comparison completed.
  Invalid plans, mismatched pins and invalid images fail before JSON output.

A different image state can change the result root even if the returned
objects stay the same. Compare the ordered evidence instead. This catches
rank changes and changes to joined objects. It cannot detect changes beyond
the query limit, undeclared dependencies or incorrect claims. The JSON is
a local review aid and provides no signed attestation.
