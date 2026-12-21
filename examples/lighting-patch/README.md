# Where can the solo light move?

A lighting designer switches one fixture from an eight-channel mode to a
fourteen-channel mode. Its start address still reads 101. Does the old
patch work, and if it doesn't, what is the smallest address change?

This [Apache-2.0](../../LICENSE) example includes an original knowledge pack,
a desk-sheet checker and a redacted receipt. The venue, fixtures and
profiles are fictional. It runs offline and sends no device commands.

## Read the sheet

The [mode chart](./sources/modes.txt), [fixture list](./sources/fixtures.txt)
and [change request](./sources/request.txt) all belong to rehearsal F9.
The channel ranges include both endpoints. The old mode used 101–108.
The new one would use 101–114 in universe 1.

| Fixture | Universe | Current range | Conflict with the new mode |
| ------- | -------: | ------------: | -------------------------: |
| key     |        1 |         85–96 |                       none |
| fill    |        1 |       109–112 |                    109–112 |
| eye     |        1 |       114–117 |                        114 |
| balcony |        2 |       101–114 |                       none |
| back    |        2 |       118–129 |                       none |

The single shared channel at 114 matters. Between key and fill only
12 channels are available. The nearest earlier fit starts at 71.
The nearest later fit starts at **118** and ends at 131. Its distance
from 101 is 17, so it wins. The balcony and back fixtures may use the same
numbers because they are on another universe.

## Replay the evidence

After installing workspace dependencies, run these commands at the repo root.

```sh
npm run build
node --test examples/lighting-patch/patch.test.mjs
node examples/lighting-patch/demo.mjs
```

The demo exports only the three text files with Knolo Box, checks the
[pin](./pin.json) and mounts the image over an in-memory MCP transport.
One `knolo_search` for `moonhall` retrieves all three passages.
`knolo_get` reads each complete object.

- SHA-256 is `722df0f2733d9968a2ffe978fde9f3b4741ee8757531abd5e4020ce6e626f6c0`.
- State root is `sha256-ad98173b69bf75290fb8003629287884aa487b5b334e9fbf3e95703165bc33ce`.

The demo runs `knolo receipt export --redact` and replays both the live and
[saved](./receipt.json) receipts using `knolo receipt verify` and
`knolo receipt cite`. It checks the object IDs and byte ranges against the
retrieved text. The saved run must reproduce the [CLI output](./verification.json).
Fresh receipt IDs may differ. The [receipt guide](../../docs/guides/receipt-bundle.md)
describes the commands. Files built for replay are temporary.

A receipt checks the retrieval. It cannot establish that the profiles
match physical equipment or that the move is correct. A separate
calculation checks the proposed change and the original mode.

## Try a different change

[patch.mjs](./patch.mjs) has no dependencies. Each fixture row contains
a label, universe, start and mode. For example, in a module beside it, run

```js
import { repatch } from './patch.mjs';

const result = repatch({
  modes: { pin: 1, pair: 2 },
  fixtures: [['top', 1, 512, 'pin']],
  change: ['top', 'pair'],
});
```

Here the requested end is 513. The report gives an overflow of one channel
and suggests 511–512. The checker validates the baseline, releases the
target's old channels and scans for consecutive free slots on that universe.
Ties go to the lower address. If no interval fits, `suggested` is null.
This model requires independent fixtures and moves one at a time. It does
not support intentional address sharing, split footprints or moving other
lights to make room.
