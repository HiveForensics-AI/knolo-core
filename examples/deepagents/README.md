# One skill path, two instrument revisions

Which rule was the agent able to read when it reported a mean?

The sensor always returns `99, 8, 10, 12`. Its calibration note lives at
`/skills/settling/SKILL.md`. Revision A discards the first reading. Revision
B discards the first two. Both notes have the same name and description.
The mean is **10, then 11, then 10** as the host selects A, B and A again.

This is an offline [Deep Agents skills](https://docs.langchain.com/oss/python/deepagents/skills)
example. A scripted chat model requests a read and an edit so the result
is reproducible. The real filesystem middleware discovers the skill, shows
its description before the read and denies the edit. Host code calculates
the mean. The example tests retrieval and tool behavior. It does not
measure a language model's ability to choose the right rule.

## Run the example

Use Node.js 22.15+ and a fresh Python 3.11–3.13 environment. The example was
tested on Windows with Python 3.13.5 and Node.js 24.24.0.

If you already have the Knolo workspace, use the repository root. With a
fresh checkout, install the workspace and build the packages first.

```sh
npm ci
npm run build
python -m pip install -r examples/deepagents/requirements.txt
python -m unittest discover -s examples/deepagents -q
python examples/deepagents/smoke.py --modules node_modules
```

To run the standalone example against published packages instead, change
to `examples/deepagents` and run these commands.

```sh
python -m pip install -r requirements.txt
npm install --prefix .runtime --no-save --no-audit --no-fund --package-lock=false --ignore-scripts "@knolo/box@0.1.4" "@knolo/cli@6.2.13" "@knolo/mcp@0.2.6"
python -m unittest -q
python smoke.py --modules .runtime/node_modules
```

Once dependencies are installed the smoke run works locally. No model
credentials, external MCP endpoint or registry account are needed.

```text
A  b6d79e76cf58  replay OK  read OK  edit denied  mean 10
B  a3aff86addde  replay OK  read OK  edit denied  mean 11
A  b6d79e76cf58  replay OK  read OK  edit denied  mean 10
```

## What happens during the run

1. [fixture.py](fixture.py) builds a one-skill image from the [reviewed note](skills/settling/SKILL.md).
   B changes one sentence. Every build runs in a new temporary directory
   with empty memory, file and transcript roots. Full expected pins are
   checked into [smoke.py](smoke.py).
2. The CLI mounts that exact export with its read policy. The official
   Python MCP client talks to the published Knolo stdio server.
   [knolo_skill.py](knolo_skill.py) verifies the mount, searches for
   `instrument settling` with room for a second match, requires exactly one
   full match and gets that specific chunk under the expected state root.
3. Before a model sees instructions, the host checks the source path and
   complete body against a locally reviewed allowlist. It exports and
   replays the search receipt, checking the selected object and result root.
   A receipt covers a lookup. Review of the instructions is a separate step.
4. Each run seeds a fresh in-memory `StateBackend` at the same virtual
   path. Only the metadata appears in the initial prompt. The fixture checks
   the full body returned through `read_file`, a denied edit and the unchanged
   copy. The last run must reproduce A's object, result root and mean even
   after B ran.

## Where to adapt it

For a trusted existing mount, pass an initialized MCP session, an approved
`Pin` and a reviewed body to `resolve`. Follow the receipt check before
calling `skill.invoke(model, question)`. Use an approved model for the
material you send it. Keep any audit records under your local data policy.
The smoke run keeps no receipts after exit.

The example accepts a single short skill in one excerpt. It rejects missing,
ambiguous, truncated or changed instructions. Multi-chunk skills need an
explicit manifest and a completeness check. A pin identifies bytes and
state. It cannot establish that the physical rule is appropriate. Filesystem
permissions apply to the agent's virtual tools. The host owns the in-memory
copy and the edition selection. Do not treat a write denial as a sandbox
for arbitrary code.

## License

Apache-2.0. This example and its tests were developed using an AI coding
assistant. All readings and calibration rules are synthetic.
