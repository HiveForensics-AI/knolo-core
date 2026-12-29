# Which storage rule did Tiny Agents read?

Two local Knolo servers can both verify their images and advertise the same four tools. Hugging Face Tiny Agents keeps the first route for each tool name. If both servers call their image `storage`, a successful query alone cannot tell a planner that it read the approved edition.

This example exercises the Python `huggingface_hub.Agent` registry and its real stdio sessions. The [integration note](../../docs/integrations/huggingface-tiny-agents.md) explains how to select an edition. The planner uses synthetic numbers and never inspects or schedules work on your disks.

## Run from the repository root

Use Node.js 20 or newer and a fresh Python 3.12 environment. Install dependencies once with network access.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install -r examples/huggingface-tiny-agents/requirements.txt
```

Then run the smoke offline. No API key, GPU, model download or hosted endpoint is needed.

```sh
python -B examples/huggingface-tiny-agents/smoke.py
```

The test builds two V5 images under a temporary directory, starts the checkout's MCP server and closes the sessions before replaying the query receipts. The directory is removed on exit. Duplicate-tool warnings are expected in the collision test.

## Expected decisions

There are 12 GiB free. Job A peaks at 5 GiB and leaves 3 GiB behind. Job B peaks at 8 GiB and leaves 1 GiB. A then B peaks at 11 GiB. B then A peaks at 8 GiB.

| Rule retrieved | Budget | Orders that fit |
| --- | ---: | --- |
| Archived `预留空间 1 GiB` | 11 GiB | A then B, B then A |
| Current `预留空间 2 GiB` | 10 GiB | B then A |

The collision test reverses registration order to check that the first server wins in either order. It rejects the unexpected edition even when the server verifies it successfully. Other tests cover incomplete or split tool routes, a wrong byte digest and a stale root.

After the host closes, the planner must reject a receipt from the other mount, substituted rule text paired with an intact receipt, and a local receipt whose digest was overwritten.

## Optional CI

A separate job can reuse the Node 20 and Python 3.12 setup in [the existing host smoke jobs](../../.github/workflows/ci.yml). Run the commands above in order. No shared fixture, repository secrets or extra service is needed.

## Provenance

Original synthetic example prepared with OpenAI Codex at the contributor's direction for [challenge #294, Lane 2](https://github.com/HiveForensics-AI/knolo-core/issues/294). Apache-2.0, as in the [repository license](../../LICENSE).
