# Finite-field reversible-circuit audit

A Lane 3 example for [the Knolo challenge](https://github.com/HiveForensics-AI/knolo-core/issues/294): an agent retrieves five public audit notes, verifies portable receipts, and independently checks an attached reversible multiplication component. A valid receipt accompanied by a mismatched modulus or incomplete evidence yields `ABSTAIN`.

The component implements `(a,b,z) -> (a,b,z XOR a*b)` in the polynomial basis of F2[x]/(x^12+x^6+x^4+x+1), on three disjoint twelve-bit registers. The emitted list has **42 standard CCX and 1005 CX**, 36 wires, no scratch wires, and no measurements. These are component resources, not a full benchmark score or an optimality result.

## Run

Node.js 20 or newer. No model, registry upload, account, or secret is used. Installing packages initially requires npm registry access; the checks themselves use only local files and stdio.

From a Knolo checkout with the standard dependencies installed and the core, box, tools, and MCP workspaces built:

```sh
node --test examples/finite-field-audit-pack/test.mjs examples/finite-field-audit-pack/host.test.mjs
node examples/finite-field-audit-pack/run.mjs --out /absolute/fresh-evidence-directory
```

The default resolves workspace binaries and imports. Alternatively, reproduce the tested published versions in an isolated directory outside the checkout:

```sh
npm install --prefix /absolute/knolo-runtime --ignore-scripts --no-audit --no-fund --save-exact @knolo/core@6.2.4 @knolo/cli@6.2.11 @knolo/mcp@0.2.4 @knolo/box@0.1.2
node examples/finite-field-audit-pack/run.mjs --runtime /absolute/knolo-runtime --out /absolute/fresh-evidence-directory
node examples/finite-field-audit-pack/replay.mjs --runtime /absolute/knolo-runtime
```

Use a fresh output directory: receipt export refuses overwrites. The runner builds and exports a files-only image using knolo-box's `buildBox` and `exportBox`, mounts that exported image through the actual stdio MCP server, calls search/get/verify/status, then runs the actual CLI `receipt export`, `receipt verify`, and `receipt cite` for each query. It checks a one-byte image corruption and a wrong pin with the CLI. It neither reads personal host scopes nor changes HOME. Its explicitly empty skills, memory and transcript roots and explicit files root contain only [notes](notes/).

Saved evidence is in [proof/results.json](proof/results.json), [five receipt verify/cite outputs](proof/receipt-output.json), [host decisions](proof/host-decisions.json), and [publish preflight report](proof/export-report.json). Local absolute output paths in the saved preflight report are replaced with the relative file name; the actual raw report remains a transient runner output.

## Pins

The included [Knowledge Image](proof/files.v5) has:

```text
sha256     c188c9050008e30d016c41d53671068fc87e726fdd570d063b338cbe7a3e2b1d
stateRoot  sha256-5cb8de704b5af2b090fd776a91fd5684ef87dfbe1432cbe9f16f407b86404433
```

The [circuit certificate](circuit.json) SHA-256 is `7f2f515b8129519b173db01369e64d1e70b4a089ec0761d60da98625b1d0b139`. The accumulator note commits this exact byte digest. `host.mjs` checks the retrieved note commitment against the bytes it parses and verifies.

For example, from this example directory with the published CLI installed in the isolated runtime:

```sh
node /absolute/knolo-runtime/node_modules/@knolo/cli/bin/knolo.mjs receipt verify proof/accumulator.receipt.json --pack proof/files.v5
node /absolute/knolo-runtime/node_modules/@knolo/cli/bin/knolo.mjs receipt cite proof/accumulator.receipt.json --pack proof/files.v5
```

The saved verification has `ok: true`, `integrity: record-and-replay`, `decision: allow`, and `redactedCaller: true`. Citation emits `knolo-verified-answer-v1`. Receipt identifiers and creation times can change on a fresh run; the image and certificate pins stay fixed for these source bytes.

## What is proved

The independent checker propagates exact square-free Boolean algebraic normal forms on 36 variables through every gate. It compares all 36 final wire functions against an independently constructed polynomial-convolution/long-division multiplication tensor. Equality of canonical Boolean polynomials proves the input/output map for all **68,719,476,736** assignments, including arbitrary accumulator contents; this number is logical coverage, not a claim that so many states were enumerated. Irreducibility is checked by division by every monic polynomial of degree at most six.

Standard CX and CCX have phase-free permutation matrices. Therefore this Boolean-function identity gives exact equality on arbitrary superpositions for that admitted gate vocabulary. The checker rejects relative-phase gates, aliased operands, unknown operations, and a modified certificate. It does not certify controlled wrappers, noisy execution, hardware decompositions, a competition submission, or global optimality.

A receipt proves integrity and replay of retrieval. The mathematical identity is checked separately. The small host is an orchestrator with trusted results of its own CLI checks and MCP reads, not an API for accepting a caller's unverified `ok: true` flags.

## Iterations and provenance

Iteration 1 retrieved all five topics, verified/cited five receipts, and rejected corrupted bytes/wrong pins. Its host had three basic abstention checks. Iteration 2 added the certificate digest inside the pinned note, checked the bytes-to-object correspondence, and exercised five distinct abstention cases; retrieval and receipt counts stayed 5/5. Iteration 3 normalized all text to LF and rebuilt the digest-bound image and receipts without changing a gate. The example-specific attributes retain LF text and disable conversion only for the binary V5 image. Staged Git blob hashes were checked against the working bytes. See [journal](JOURNAL.md) and [baseline metrics](proof/baseline-results.json).

The circuit was produced in the contributor's earlier finite-field component workshop, then CX blocks were resynthesized while preserving their binary linear maps. Its tower construction uses seven evaluations over GF(8), each with six binary products. This example copies the emitted list and checks it independently; it does not require the generator, a simulator wheel, or a vendor SDK.

All five notes, fixtures and example code are offered under [Apache-2.0](LICENSE). OpenAI Codex automation prepared and tested this example. The human submitting an entry is the entrant and remains responsible for contribution rights and the challenge's licensing confirmation. No acceptance, prize, or funding assurance is claimed.

Existing workflow references: [pack sharing](../../docs/guides/pack-share-mount.md), [portable receipt bundles](../../docs/guides/receipt-bundle.md), [verified answers](../../docs/guides/verified-answer.md), and [research packs](../../docs/guides/research-packs.md).
