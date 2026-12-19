# Offline digital-evidence handoff pack

**Lane 3: Knowledge Pack.** This example supports a reviewer receiving a small
evidence transfer: compare its exact inventory, verify its raw bytes against a
previously recorded manifest pin, and check the supplied custody history before
starting analysis. It includes original, reusable procedures, a redistributable
V5 image and a fully local demonstration.

The important negative case has **unchanged files and a custody gap**. The handoff
must remain on hold even though a Knolo receipt for the retrieved guidance
verifies. These are different checks, reported separately.

## Run the complete demonstration

From the repository root, with Node.js 20 or newer:

```sh
npm ci --workspace @knolo/core --workspace @knolo/box --workspace @knolo/cli --workspace @knolo/tools --workspace @knolo/mcp
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/evidence-handoff-pack/assess.test.mjs examples/evidence-handoff-pack/smoke.test.mjs
```

For the JSON summary without the test runner:

```sh
node examples/evidence-handoff-pack/run.mjs
```

The script:

1. Copies only the five original skills into each of two temporary publisher
   directories. It runs `buildBox` and `exportBox` with Apache-2.0 and checks
   that only the skills scope was built. Files, memory and transcripts have
   empty roots. Publication findings and overrides must both be empty.
2. Requires identical exported bytes from both independent builds and compares
   them with the committed image, policy and pin.
3. Copies the exported image and policy to a temporary consumer. A real MCP SDK
   client starts `@knolo/mcp` over stdio, searches for each procedure, reads the
   expected source with `knolo_get` and checks the mounted image.
4. Exports five real query receipts using `knolo receipt export --redact`, then
   runs `knolo receipt verify` and `knolo receipt cite` against the copied image.
5. Replays the committed receipts in a separate offline reviewer directory that
   contains only the image and bundles. Results must match the saved verify/cite
   output. Changed image bytes and changed query text must be rejected.
6. Assesses every synthetic handoff case and compares its status and issue codes
   with the expected outcomes below.

The demo and its subprocesses install an exercise guard that rejects HTTP,
fetch, TCP and TLS connections. Dependency installation is a separate network
step. No model, registry, query server or vector database is needed at runtime.
The guard is a regression check, not a general sandbox.

Default runs write only under a fresh temporary directory and leave committed
artifacts unchanged. The smoke test checks this. All subprocess waits are
bounded, and the MCP transport and temporary directory are closed on exit.

## Pack contents and pin

| Skill                                                    | Review question                                                    |
| -------------------------------------------------------- | ------------------------------------------------------------------ |
| [Manifest inventory](skills/manifest-inventory/SKILL.md) | Is this the expected manifest and the exact listed file set?       |
| [Byte integrity](skills/byte-integrity/SKILL.md)         | Do the raw byte lengths and SHA-256 digests match?                 |
| [Custody continuity](skills/custody-continuity/SKILL.md) | Does every supplied transfer connect the recorded holders?         |
| [Discrepancy hold](skills/discrepancy-hold/SKILL.md)     | Which failures require preservation and further review?            |
| [Trust limits](skills/trust-limits/SKILL.md)             | What do the manifest pin and the Knolo receipt actually establish? |

The exported [skills.v5](verification/skills.v5) is 24,282 bytes with 21 chunks.
Its [pin](verification/pin.json) is:

```text
sha256:   6b5fe5b739b3ab73e6463d050dc9ebb6a6515e355290e211dd1d8d77554d5cd9
stateRoot: sha256-10d3e54984ad263679b7695c65506c2329fbab67def0e1d5a301fd12740c8ae5
```

The [export report](verification/export-report.json) records the successful
Apache-2.0 preflight with no findings or overrides. Its destination is normalized
to `skills.v5` for portability. The [policy](verification/policy.json) allows
`box:reader` to query and read chunks. Sources and line locators survive retrieval.

## Inspect the committed receipts directly

This example uses the existing [pack sharing](../../docs/guides/pack-share-mount.md),
[receipt bundle](../../docs/guides/receipt-bundle.md) and
[verified answer](../../docs/guides/verified-answer.md) workflows.

From the repository root, after building the local CLI dependencies:

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/evidence-handoff-pack/verification/custody.bundle.json --pack examples/evidence-handoff-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/evidence-handoff-pack/verification/custody.bundle.json --pack examples/evidence-handoff-pack/verification/skills.v5
```

The saved [verify/cite output](verification/receipt-results.json) contains five
`ok: true`, `integrity: "record-and-replay"`, `decision: "allow"` results and five
`knolo-verified-answer-v1` objects. [Retrieval output](verification/retrieval.json)
records each query, object ID, source and returned procedure. These are actual
query receipts, not hand-written evidence receipts. Caller identity is redacted;
the public query text remains visible. Bundles are unsigned and do not establish
issuer authenticity.

To mount the image in another local MCP client, run:

```sh
node packages/cli/bin/knolo.mjs mount add sha256:6b5fe5b739b3ab73e6463d050dc9ebb6a6515e355290e211dd1d8d77554d5cd9 --path examples/evidence-handoff-pack/verification/skills.v5 --policy examples/evidence-handoff-pack/verification/policy.json --config ./handoff-mcp.json --id evidence-handoff --agent reviewer --audit-dir ./handoff-audit
node packages/mcp/bin/knolo-mcp.mjs --config ./handoff-mcp.json
```

The second command is a stdio server for an MCP client. The automated demo
performs that client interaction and exports the resulting receipts.

## Synthetic handoff cases

[cases/](cases/manifest.json) contains exactly two synthetic text files, their
manifest, a separately supplied expected manifest pin and four transfer events.
Both items move from `demo-collector` through `demo-handler` to `demo-reviewer`.
The configured receiving reviewer is independent of the supplied custody record.
No real device, account, disk image or incident was acquired.

| Case                                                        | Expected status  | Issue code              |
| ----------------------------------------------------------- | ---------------- | ----------------------- |
| Complete transfer                                           | READY_FOR_REVIEW | None                    |
| One changed byte, unchanged length                          | HOLD             | DIGEST_MISMATCH         |
| Missing file                                                | HOLD             | MISSING_FILE            |
| Unlisted attachment                                         | HOLD             | UNEXPECTED_FILE         |
| Changed file and replacement manifest, earlier pin retained | HOLD             | MANIFEST_PIN_MISMATCH   |
| Unexplained releasing custodian, all bytes intact           | HOLD             | CUSTODY_GAP             |
| Missing final transfer                                      | HOLD             | INCOMPLETE_HANDOFF      |
| Transfer before the previous recorded event                 | HOLD             | CUSTODY_TIME_ORDER      |
| Wrong digest recorded on receipt                            | HOLD             | CUSTODY_DIGEST_MISMATCH |

[assessments.json](verification/assessments.json) records the full results,
including separate manifest-pin, inventory, byte-integrity and custody checks.
Every result keeps `originAuthenticated: false` and `claimTruthEstablished: false`.
Findings contain stable codes and item identifiers, never file contents.

The checker also rejects malformed UTF-8/JSON, duplicate IDs, ambiguous or
traversing paths, invalid timestamps, unknown custody items, invalid sequences
and oversized item/event lists. It accepts buffers supplied by this fixed fixture
loader; it does not walk arbitrary evidence paths, unpack archives or acquire
devices. It is a bounded executable teaching example, not a production forensic
case-management system.

## Review and regeneration

The [three-platform workflow](../../.github/workflows/evidence-handoff-pack.yml)
runs the assessment and offline smoke tests on Node.js 20. To regenerate the
exported image and receipt artifacts intentionally after reviewing a content
change:

```sh
node examples/evidence-handoff-pack/run.mjs --record
node --test examples/evidence-handoff-pack/assess.test.mjs examples/evidence-handoff-pack/smoke.test.mjs
```

Review the resulting image pin, retrieved procedures, assessment results and
receipt changes together. Update the pin in this README and the mount example
when the skills image changes. `--record` does not regenerate the evidence
manifest or its expected pin. Receipt IDs and timestamps change on regeneration;
the skills image must remain byte-identical when the skills do not change.

## Sources, license and limits

All skills, synthetic records and scripts are original
[Apache-2.0 material](LICENSE). [SOURCES.md](SOURCES.md) identifies the NIST and
SWGDE publications that inform the procedures and distinguishes their guidance
from this example's schema and rules. No third-party documents are bundled.

A matching digest establishes comparison with an expected byte string. It does
not authenticate a collector. Supplied custody statements can be internally
consistent and still be false. A manifest pin delivered by the same unknown
sender needs an independent trust process. The fixture's pin is a reviewed test
input, not such a process. A Knolo receipt establishes replay against the pinned
guidance image; it does not attest that an evidence transfer occurred.
READY_FOR_REVIEW permits only the next review step in this demonstration. No
certification, legal admissibility, claim truth or real-world provenance is
asserted.
