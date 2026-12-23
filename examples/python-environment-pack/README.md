# Python environment troubleshooting pack

An original, Apache-2.0 Knowledge Pack for an assistant helping with Python installation errors: externally managed installations, pip/interpreter mismatch, activation and safe environment recreation. The four short source notes are intentionally bounded to local environment diagnosis. They contain no private memory, transcripts or credentials.

This is a Lane 3 entry for the [Knolo Open-Source Challenge](https://github.com/HiveForensics-AI/knolo-core/issues/294). It is a reusable pack and an executable receipt demonstration, not an LLM-generated answer service.

## Run offline from this checkout

From the repository root, with Node 20+ and npm:

```bash
npm install
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/python-environment-pack/smoke.test.mjs
node examples/python-environment-pack/run.mjs ./python-env-demo
```

After dependency installation, the demo needs no network, account, model or API key. Choose a **new** output directory; the script refuses an existing directory. It builds with `@knolo/box` using only the explicit `sources/` root, leaves skills/memory/transcript roots empty, and does not change HOME or inspect a real agent profile. It starts the local MCP server over stdio, searches for the diagnostic marker `venvselector`, gets the matching note, then runs the CLI receipt export, verify and cite commands. The resulting image, policy, mount config, receipt and verification report stay in the output directory for inspection.

The smoke test builds in two temporary directories, checks that both image pins match, and removes those temporary directories afterward. It also checks refusal to overwrite output and rejection of a changed receipt query or changed image by **both** verify and cite. The root `npm test` includes this smoke.

## Reuse the included image

[fixture/files.v5](fixture/files.v5) is built from the included source notes, with a fixed build time for reproducibility. The matching [policy](fixture/policy.json), [pin](fixture/pin.json), [query receipt](fixture/query.receipt.json) and [verification output](fixture/verification.json) are included. The image's pin is:

```text
sha256:    4dd3959e0cef61ec01f4fe38863c565fcc0698d0160538fc068d120e0d01388b
stateRoot: sha256-86570818325cb271486c13f634b3fd05865b3240bd50385e0a4770268161bcbd
```

To check the committed receipt against the committed bytes:

```bash
node packages/cli/bin/knolo.mjs receipt verify examples/python-environment-pack/fixture/query.receipt.json --pack examples/python-environment-pack/fixture/files.v5
node packages/cli/bin/knolo.mjs receipt cite examples/python-environment-pack/fixture/query.receipt.json --pack examples/python-environment-pack/fixture/files.v5
```

Verification reports `ok: true`, `integrity: record-and-replay` and `decision: allow`. Cite emits `knolo-verified-answer-v1` with the bundle digest and the image pin. A new query gets a new receipt ID and bundle digest; those identifiers are not expected to be reproducible. The image pin is reproducible.

The [MCP config](knolo-mcp.json) mounts only this image, pinned by both byte digest and state root. From the repository root:

```bash
node packages/mcp/bin/knolo-mcp.mjs --config examples/python-environment-pack/knolo-mcp.json
```

Use `knolo_search` with `{"query":"venvselector","imageIds":["files"]}`. This returns the interpreter-selection note; `knolo_get` retrieves it using the returned object ID and pinned state root. Ordinary questions can use other words from the notes. The marker makes the test deterministic, not a claim about natural-language answer quality.

## Diagnose the actual interpreter

The pack explains the diagnosis; `diagnose.py` performs the read-only metadata check with Python 3.10+ and no third-party dependencies:

```bash
python examples/python-environment-pack/diagnose.py pip
python -m unittest discover -s examples/python-environment-pack -p 'test_*.py' -v
```

For troubleshooting in a public issue, add `--summary` to the command above. The JSON then contains only the Python version, virtual environment status and whether the distribution was found. It omits local paths, package names and package versions. Metadata errors omit details in this mode. Share only the JSON, since your command line may identify the package.\n\nRun the script with the **same executable that runs the failing application**. Its JSON gives that executable, environment prefixes, whether it is a virtual environment, and the requested distribution's version/location or `installed: false`. A missing distribution is a normal diagnostic result (exit 0); invalid usage exits 2. A missing or blank Version field indicates incomplete metadata and exits 1. For packages loaded from ZIP files, the location includes the archive path. A distribution name can differ from its import name, such as Pillow and PIL.

It reads installation metadata without importing the inspected package, installing packages, executing a shell command or attempting repairs. The synthetic installed-package test contains an `__init__.py` that raises if imported. Other tests cover missing distributions, invalid usage and environment-prefix detection. This optional diagnostic is separate from the Node-only MCP smoke. Its output contains local paths: review it before sharing, and do not add private machine reports to the public pack.

## License and limits

All notes and example code are original contribution material under the [Apache-2.0 license](LICENSE). The pack has the same license; no third-party documentation is redistributed. See the [source notes](sources/interpreter-selection.md) before using their advice. Review commands before applying them to a real machine; the example does not install or delete anything on the user's behalf.

A receipt proves integrity, the committed policy decision and replay against a specific image. It does **not** prove that a troubleshooting recommendation is correct, current, or appropriate for a particular computer. Do not describe the citation object as an endorsement of an answer. See the existing [receipt guide](../../docs/guides/receipt-bundle.md) and [verified-answer guide](../../docs/guides/verified-answer.md).
