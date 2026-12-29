# Fitment evidence: a cautious local-first pack

This example helps an agent structure a collision-parts fitment inquiry without
guessing from incomplete information. It packages three reusable skills as a
pinned Knolo Knowledge Image, mounts it in the actual `@knolo/mcp` stdio
server, and exports and verifies the server's real query receipt. A small
evaluator illustrates how explicit positive, negative, conflicting,
stale, and missing assertions lead to different responses.

**The catalog, vehicles, part number, suppliers, and assertions are entirely
fictional.** Neither the evaluator nor the receipt establishes real-world
fitment. A seller must independently check the actual supplier's authority,
the source, and all applicable vehicle and part attributes before making a
promise. Do not put a VIN, private customer information, credentials, or
private conversations in a public pack or receipt.

## Pack and license

| Item       | Value                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| Image      | [`verification/skills.v5`](verification/skills.v5)                        |
| SHA-256    | `d61b7d438facd3cd9b6d80ce6f7d9f03ff3f54b373e63c1ab90d600a2db7cbd6`        |
| State root | `sha256-5585971c5084150fe2ac4f6043ea58322e34a96786049fd2ba2ff530723547e2` |
| License    | Apache-2.0, as in the repository                                          |

The skills in [`skills/`](skills/) describe intake, source provenance,
freshness, conflicting evidence, and customer communication. The image was
built with `knolo-box` and exported without private scopes. The generated
[export report](verification/export-report.json),
[pins](verification/pins.json), and [policy](verification/policy.json) are
included. The skills, example, and tests were prepared with an AI agent; the
person submitting the contribution is responsible for the license and entry.

## Run the example

From this repository's root, with Node.js 20 or later:

```bash
npm ci --ignore-scripts
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/fitment-evidence-pack/fitment.test.mjs
node examples/fitment-evidence-pack/build.mjs
node examples/fitment-evidence-pack/verify.mjs
```

The builder points every scope at explicitly chosen roots: the example's
authored skills, and empty `files`, `memory`, and `transcripts` scopes. Its
temporary configuration and output are removed on exit; the exported image,
policy, and pin are copied into `verification/`. `verify.mjs` starts the MCP
server with a read-only pinned mount. It evaluates a synthetic conflict, uses
that decision to search and retrieve the relevant skill, then exports a
redacted receipt through the CLI. It verifies and cites the receipt
and checks that a changed receipt and a changed image are both rejected. It
updates the included receipt and JSON verification reports on each run.

The included [receipt](verification/search.receipt.json),
[verify output](verification/search.verify.json), and
[cite output](verification/search.cite.json) can also be checked directly:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/fitment-evidence-pack/verification/search.receipt.json \
  --pack examples/fitment-evidence-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/fitment-evidence-pack/verification/search.receipt.json \
  --pack examples/fitment-evidence-pack/verification/skills.v5
```

A receipt is an integrity check for the image and the recorded query, **not**
proof that the contents are true or that the source is authorized. Redaction
removes the caller, not the search terms. This example searches only the
generic word `conflict` and puts no customer information in its receipt. The
receipt proves the skill query, not the evaluator's decision or the sample
records.

## Synthetic decision examples

The fixed [fixture](fixtures/demo.json) describes an invented left-hand panel
for a fictitious hatchback. Given the same SKU and vehicle attributes:

| Input or evidence                                  | Demo result | Why                                                  |
| -------------------------------------------------- | ----------- | ---------------------------------------------------- |
| 2019, current matching positive                    | `supported` | The explicit sample assertion covers that tuple.     |
| 2021, current matching exclusion                   | `excluded`  | The sample record explicitly excludes that tuple.    |
| 2020 or opposite side                              | `unknown`   | Absence of a matching positive is not an exclusion.  |
| Matching positive and exclusion                    | `conflict`  | Both source identifiers are retained for escalation. |
| Missing field, malformed record, or stale evidence | `unknown`   | The example fails closed instead of guessing.        |

[`fitment.mjs`](fitment.mjs) deliberately covers only the fixed fields in the
fixture. Real catalogs can require trim, market, production date, lamp or
sensor options, original part numbers, and other constraints. Its 365-day
freshness window is an example policy, not an industry standard. A malformed
record anywhere in the supplied set returns `unknown`; the caller should
repair or separate records before re-evaluating. The function cannot verify a
publisher's identity or whether the supplied assertions are complete.

The tests use a fixed decision date to remain reproducible. They cover explicit
exclusion versus absence, missing and mismatched fields, disagreements,
freshness boundaries, bad dates, malformed assertions, and source retention.
