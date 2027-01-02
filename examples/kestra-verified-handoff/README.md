# Kestra verified handoff — Lane 2 integration

A local Kestra workflow consumes a pinned, public, synthetic Knolo pack. Unlike a host configuration or a direct-only MCP smoke script, this example separates retrieval, independent verification/relevance review, and a conditional downstream output into actual Kestra tasks. It needs no language model, API key, hosted vector database, or new server proxy. Only a harmless fictional handoff file is emitted; this is not production approval machinery.

The original pack, receiver and review logic come from the author's separate, openly licensed Lane 3 [Verified Agent Handoff](https://github.com/himanshu748/verified-agent-handoff/tree/c426299ebdbea3ee15bd1a01afccbbb5e483d332). This is openly acknowledged reuse, not a second claim for the same pack. This contribution is the new Kestra flow and task-level transport, decision and branch verification. It does not copy the other participant's existing basic Kestra adapter [#2784](https://github.com/HiveForensics-AI/knolo-core/pull/2784).

## Workflow

1. `fresh_mcp_receipt`: start a new local MCP process, request a chosen synthetic query and export the caller-redacted portable receipt. Store the receipt and actual hits as Kestra output files.
2. `verify_and_review`: read those outputs from Kestra internal storage, verify the receipt against the original image using the actual Knolo CLI, independently cite it and check query binding, fact coverage, and the reviewed fixture dependencies.
3. `branch_on_evidence`: run the harmless `release_synthetic_handoff` task only if verification and review allow. Otherwise log the hold and fail the workflow with the stored decision artifact available.

| Input | Expected decision | Expected workflow branch |
|---|---|---|
| valid | ALLOW | release a local fictional handoff |
| unrelated | HOLD (receipt can still verify) | stop; no release task |
| partial | HOLD (receipt can still verify) | stop; no release task |
| corrupt | HOLD (CLI rejects edited copy) | stop; no release task |

A valid receipt establishes integrity/replay, not factual truth, relevance or permission to act. All fixtures are fictional. Never mount private transcripts, credentials, memory or customer data. The Process runner has host access; run this example only in an isolated, controlled local environment and use a fixed administrator-controlled checkout path. Do not expose the Kestra test instance or its API publicly. The flow has no trigger and no external delivery side effects.

## Run

Requirements: Node 20+, npm, Python 3.12, Kestra OSS 1.3.17 + compatible Shell Commands plugin.

Start at the **repository root**. The example has its own lockfile outside the root npm workspaces. Install its local binaries, run the four unit tests and render the flow from the example directory:

```sh
cd examples/kestra-verified-handoff
npm ci --ignore-scripts --no-audit --no-fund
python3 -m unittest -v orchestrate_test.py
python3 render_flow.py > flow.yml
```

The renderer embeds the absolute path of this example directory. The Process worker must see the checkout and its installed dependencies at that same path, with `python3` and `node` on its PATH. Use a trusted, administrator-selected location. If the path changes, render and import the flow again.

Import `examples/kestra-verified-handoff/flow.yml` into local Kestra and execute `examples.knolo / verified_knolo_handoff` once for each `scenario` above. Expect one SUCCESS and three deliberate FAILED runs. For each HOLD, confirm that `verify_and_review` succeeded and `stop_handoff` failed without a release.

Inspect task states and output files for each execution. See `orchestrate.py` for the independent receipt and relevance checks. A direct Python run validates the underlying scripts but does not demonstrate a Kestra execution. See the validation record for precisely what was actually run.

## License and disclosure

Apache-2.0. Original public synthetic fixture and earlier local receipt logic acknowledged above; new orchestration developed with AI assistance. No real secrets or customer data. Submitted only after owner approval.
