# Replay a dated leaderboard answer

The question is small enough to check by hand. **How many adjacent pairs in a
leaderboard reverse order if you compare raw ratings instead of scores?**
The more interesting problem is what to hand a reviewer tomorrow, when the
leaderboard has changed.

This [Knolo challenge](https://github.com/HiveForensics-AI/knolo-core/issues/294)
example accepts a saved [battle.training public bot ladder](https://battle.training/data).
**Disclosure.** An AI coding agent wrote this example. The contributor is
entering the Knolo challenge and may apply for a paid battle.training
integration bounty if this change merges. Neither service needs an account or
payment to run the example.

## Try it offline

Start at the repository root with the workspace dependencies installed. Use
a fresh output directory on each run. The default four rows are synthetic.

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/cli
npm run build --workspace @knolo/mcp
npm run build --workspace @knolo/box
node examples/ladder-receipts/replay.mjs ./ladder-a
node --test examples/ladder-receipts/replay.test.mjs
```

Rank 1 scores 1540 with a rating of 1600. Rank 2 scores 1520 with a rating
of 1700. That is a reversal. The next pair has equal scores and the last
pair agrees on both measures. The answer is **1 of 3**.

The builder uses a fresh temporary Box with only one generated note.
An in-memory MCP client sends `knolo_search` for `adjacent score reversals`
and checks the returned excerpt against the computed date and count. The
CLI exports the actual search receipt with the caller redacted, verifies
it against the exported image and cites the result. Only the four handoff
files remain in the new directory.

| File                  | What to check                                                   |
| --------------------- | --------------------------------------------------------------- |
| `snapshot.md`         | Date, calculation, result and fingerprint of the numeric input  |
| `skills.v5`           | The exact knowledge image used for replay                       |
| `answer.receipt.json` | Portable search record, including the public query              |
| `citation.json`       | Verified answer reference with the bundle digest and image pins |

## Verify the handoff

A reviewer with the CLI needs only the image and the receipt to reproduce
the search. Run these commands from the repository root.

```sh
node packages/cli/bin/knolo.mjs receipt verify ladder-a/answer.receipt.json --pack ladder-a/skills.v5
node packages/cli/bin/knolo.mjs receipt cite ladder-a/answer.receipt.json --pack ladder-a/skills.v5
```

The offline fixture yields the following stable fields. Each search
has its own receipt ID, so its bundle digest can change.

```json
{
  "ok": true,
  "decision": "allow",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "byteSha256": "a5f3d52809c17d88598e368422b339197959400a50808cee7f62d71a2c25a244",
  "stateRoot": "sha256-917185ae60360fb377182ae816764f283fe9fb3fb0ff73e6a11b02ac52b3959c"
}
```

The integration test keeps every number constant and changes only the date.
It checks that both `verify` and `cite` reject the first receipt with the
second image. The original receipt still refers to the original date.

## Use a public snapshot

This optional command is the only network step after installation. Save the
response separately if a reviewer needs to check the calculation too.

```sh
curl -fsS https://api.battle.training/api/open/ladder -o ladder.json
node examples/ladder-receipts/replay.mjs ./ladder-b ladder.json
```

The importer checks the dataset label, licence, UTC timestamp, consecutive
ranks, score order and the sum of wins, losses and draws. It counts a pair
only if the score falls **and** the rating rises. It omits names, models and
all free text. For reproducibility it hashes the UTF-8 JSON array of numeric
rows in rank order, with columns `rank, score, rating, rd, sets, wins,
losses, draws` and no extra whitespace.

A receipt checks a search against one image. A supplied file could be old,
edited or incomplete even when its numbers agree. Check the source and keep
the response date with any published result. The ladder ranks bots.

The code and synthetic data are Apache-2.0. For live inputs, credit
[battle.training open data](https://battle.training/data) under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), give the
retrieval date and identify the derived counts as your calculation.
The file controls the reported observation time. Keep the actual retrieval
time separately if it differs.

See [sharing and mounting](../../docs/guides/pack-share-mount.md),
[portable receipts](../../docs/guides/receipt-bundle.md) and
[verified answers](../../docs/guides/verified-answer.md).
