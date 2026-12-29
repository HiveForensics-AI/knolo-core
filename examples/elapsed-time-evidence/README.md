# Did the request really take five seconds?

Three spans have **identical wall timestamps**, 5012 milliseconds apart.
A support agent deciding whether to escalate a slow request should give
three different answers. The one-second latency budget is inclusive.

| Drill | Wall delta (ms) | Paired elapsed time | Slow? | Note to retrieve |
| --- | ---: | ---: | --- | --- |
| Jump | 5012 | 12.75 ms | No | Forward discrepancy |
| Stall | 5012 | 5012 ms | Yes | Compatible endpoints |
| Restart | 5012 | Unknown | Withhold | Unpaired timers |
| Rollback | -2988 | 12.75 ms | No | Backward discrepancy |
| Rounding edge | 13 | 12.75 ms | No | Compatible endpoints |

This is an offline incident drill and reusable Apache-2.0 Knowledge Image.
A local function computes each verdict from the supplied measurements.
The agent retrieves the matching field note over stdio MCP. Only four fixed
questions leave the calculation step. The reader checks the top source
and its object ID, exports a redacted receipt, replays it and produces a
citation. Two cases need the same note, so five drills use four queries.

## Run from the repository root

Use Node 22 with the workspace dependencies from `npm ci`. The arithmetic
tests also run on their own with just Node.

```sh
node --test examples/elapsed-time-evidence/elapsed.test.mjs
npm run build --workspace @knolo/box --workspace @knolo/mcp --workspace @knolo/exchange
node examples/elapsed-time-evidence/replay.mjs
```

Expect five rows followed by `Recorded receipt and regenerated image agree.`
and `Live queries verified and cited: 4`. The script builds from [the four
notes](./notes.md) in an isolated temporary home, checks the public export
report, mounts the pinned image, and compares rebuilt bytes with the
committed image. It cleans up its own temporary directory and leaves the
checkout alone. A fresh receipt ID and time on each run are expected.

To make a separate set of shareable files, pass `--export NEW_DIRECTORY`
to the replay script. The directory must be new and its parent must exist.
The default run also verifies the recorded forward-jump receipt against
the committed image.

## Check a receipt without rebuilding the image

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/elapsed-time-evidence/ahead.receipt.json --pack examples/elapsed-time-evidence/elapsed.v5
node packages/cli/bin/knolo.mjs receipt cite examples/elapsed-time-evidence/ahead.receipt.json --pack examples/elapsed-time-evidence/elapsed.v5
```

The [recorded CLI output](./recorded.json) includes the following pin.

| Field | Value |
| --- | --- |
| sha256 | `e60c9ae4ba52e667e1a1781a86d5f5f28b7d335809478d2b2a323430f9bd589f` |
| stateRoot | `sha256-a02867e950bace8ef4a4d4db7dc2e841c02119a3136ef3dfe7ab2b42c4dce0d2` |
| verify | `ok: true`, `record-and-replay`, redacted caller |
| cite | `knolo-verified-answer-v1`, bundle `sha256-7f996f57ac43df9ef8e40e0aeca40780b710b42834f6bd1b077fad02c6a17c1e` |

A successful replay links a query to a particular returned chunk in this
image. It cannot authenticate the supplied event, establish that a
clock was adjusted, or validate the calculation. Those are separate
questions. The [tests](./elapsed.test.mjs) check the arithmetic, including
a sweep over 1,000 start phases for each of eight durations.

## Use the diagnostic on a paired span

```js
import { assess } from './examples/elapsed-time-evidence/elapsed.mjs';

const result = assess({
  start: { wallMs: '1800000000000', tickNs: '9007199254740993', domain: 'a' },
  end: { wallMs: '1800000005012', tickNs: '9007199267490993', domain: 'a' },
  budgetNs: '1000000000',
  maxSpanNs: '60000000000',
});
console.log(result.rule, result.elapsedNs, result.slow); // ahead 12750000 false
```

- Pass signed 64-bit decimal strings, including for nanoseconds. Converting
  a large counter through a JavaScript number first can lose precision.
- A domain names one continuous monotonic timer instance. Pair the events
  first. If an endpoint has no tick, omit it. A missing reading, mismatched
  domain or implausible delta gives `slow: null`. Keep that distinct from
  `false`. Do not infer a duration by subtracting clocks on different hosts.
- `maxSpanNs` must bound the true interval below half a 64-bit counter
  cycle. Under this assumption, unsigned modular subtraction handles a
  signed rollover. A reset under a reused identifier can still fool the
  caller. See the [Java timer contract](https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/System.html#nanoTime()).
- The wall window models two timestamps floored to milliseconds. With
  duration `d` and an allowed total measurement mismatch `s`, the bounds
  are `floor((d - s) / 1e6)` and `ceil((d + s) / 1e6)`. Use `slackNs`
  for that nonnegative mismatch, default zero in the synthetic drills.
  Adapt the model for coarser clocks or timers with different suspend
  semantics. The slow decision uses raw measured nanoseconds.

All examples and field notes are original synthetic material under
[Apache-2.0](../../LICENSE). No customer data or trace files are required.
