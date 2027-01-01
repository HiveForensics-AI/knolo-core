# Compare retrieval coverage in SparkACEHarness

After a prompt change, did the agent get additional evidence or another
copy of the same excerpt? This example compares two Knolo search bundles
from one pinned V5 image. It runs a [SparkACEHarness structured skill](https://github.com/XHToken/spark-ace-harness/blob/45b8d5fa06f744e035667becd115bef1b1b212e1/docs/CONFIGURATION.md#custom-skills)
on the device. It needs no model, API key, server or account.

The [demo image](../glama/README.md) contains a refund policy and an
overview. Search for `refunds` with a 64-byte excerpt cap. Then search for
`refunds OR receipt` with a 96-byte cap. The second search keeps the
original 64 bytes, adds another 32 from that object and adds 96 from the
overview. Switching to `receipt` alone with the original cap replaces the
entire excerpt despite the identical length.

| Change                 | Kept | Removed | Added |
| ---------------------- | ---: | ------: | ----: |
| Wider search and cap   |   64 |       0 |   128 |
| Reverse the comparison |   64 |     128 |     0 |
| Change sources only    |    0 |      64 |    64 |

Counts refer to the union of half-open byte ranges in `receipt.returned`,
grouped by object ID. Order, duplicate spans and overlapping excerpts do
not increase coverage. This measures the recorded excerpts. It cannot
establish who produced a bundle, whether the model used those bytes or
whether a claim is correct.

## Did the refund deadline survive?

Start with `refunds` and a 96-byte cap. In the pinned [policy text](../glama/docs/refunds.md),
bytes `[58, 65)` spell `30 days`. Mark those bytes as required for this
comparison. Change the query to `refunds OR receipt` with a smaller cap
per result. Both documents now match.

| Cap | Total returned | Kept | Removed | Added | Missing from `30 days` |
| --: | -------------: | ---: | ------: | ----: | ---------------------: |
|  58 |            116 |   58 |      38 |    58 |                7 bytes |
|  64 |            128 |   64 |      32 |    64 |                 1 byte |
|  65 |            130 |   65 |      31 |    65 |                0 bytes |

All three responses grew. Only the last one kept the whole deadline.
The host test below runs all three comparisons. It also tries to start
from the truncated 64-byte result, which fails the baseline check.

## Run the checks

From the Knolo repository root, after `npm install`:

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
node --test examples/sparkaceharness/smoke.test.mjs
python3 -I -B examples/sparkaceharness/test_delta.py
```

The first Node test runs live local searches and checks the projection and
citations. The second skips until both host paths are configured. The
Python test compares interval arithmetic with explicit sets of bytes.

For both Node tests, use Node 24.11+ and Python 3.11+. The example imports
the host's source modules at a specific commit. Use a trusted checkout.
Only the catalog's `yaml` and the executor's `jsonschema` dependencies
are needed. One way to prepare an isolated checkout on macOS or Linux:

```sh
demo=$(mktemp -d)
export SPARK_HOME="$demo/harness"
git clone https://github.com/XHToken/spark-ace-harness.git "$SPARK_HOME"
git -C "$SPARK_HOME" checkout --detach 45b8d5fa06f744e035667becd115bef1b1b212e1
npm install --prefix "$demo" --ignore-scripts --no-save yaml@2.9.1
python3 -m venv "$demo/env"
export SPARK_PYTHON="$demo/env/bin/python"
"$SPARK_PYTHON" -m pip install jsonschema==4.26.0
node --test examples/sparkaceharness/smoke.test.mjs
```

Setup needs network access. The tests run offline. The host test loads
the skill from the user skill catalog and dispatches `op_knolo_delta`
through `StructuredSkillExecutor`, including the host's approval steps.
It leaves the desktop user's actual skills and settings alone.

## Compare your own bundles

Keep [two unredacted query bundles](../../docs/guides/receipt-bundle.md)
private. In this example `before.json` and `after.json` are the original
export bytes. Supply a trusted image, its expected pins and the expected
principal independently. From the repository root with the host paths set:

```js
import { readFile } from 'node:fs/promises';
import { compare } from './examples/sparkaceharness/compare.mjs';

const result = await compare(
  {
    before: await readFile('before.json'),
    after: await readFile('after.json'),
    image: await readFile('examples/glama/demo.v5'),
    pins: JSON.parse(await readFile('examples/glama/pins.json')),
    principal: 'mcp:reader',
  },
  { harness: process.env.SPARK_HOME, python: process.env.SPARK_PYTHON }
);
console.log(result.bytes, result.citations);
```

To track one passage, also supply `required: { objectId, start, end }` in
the first argument. Choose the ID from the pinned source you want to keep
and use UTF-8 byte offsets within that object. Check
`result.bytes.missingRequired === 0` before accepting the change. The
comparison rejects an empty range or one missing from the baseline. A hit
on another object at the same offsets cannot fill the gap. Without
`required`, the original three counts are returned.

The Node host calls `citeReceiptBundle` for each side, requires replay,
an allowed decision and the same expected pins and principal. It retains
both citations and strips the optional reference. Spark sees only per-run
object numbers and byte offsets. Keep these private if excerpt lengths
or overlap are sensitive. Only `spans.json` can be read and `delta.json`
written in the fresh work directory. The host matches both file digests
against Spark's execution receipt before returning the counts. It removes
the directory on exit from the operation. Trust the checkout, local file
system, skill code and interpreter as you would other local code.
