# Pick a Knolo excerpt with Ollama

Use this when the user needs the exact wording of a policy. The example
retrieves up to four authorized hits from a pinned image. A local model can
pick one or abstain. The application copies the selected excerpt, object ID,
image ID, state root and receipt ID directly from the search hit.

## Run

From the repository root with Node 22.13+ and npm:

```sh
npm ci
npm run build --workspace @knolo/mcp
node --test examples/ollama-evidence/smoke.test.mjs
```

The smoke builds a temporary two-record image and connects the MCP client
and server in memory. It substitutes a deterministic Ollama response so
the default run works offline after setup. It also checks zero hits,
abstention, a mismatched receipt, invented citation fields, invalid indices
and transport failures.

For a live test, start a local Ollama server on 127.0.0.1:11434 with cloud
features disabled and choose an already installed local model that supports
structured outputs. For example, in a POSIX shell:

```sh
KNOLO_OLLAMA_LOCAL_MODEL=gemma3:4b node --test examples/ollama-evidence/smoke.test.mjs
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
node examples/ollama-evidence/ask.mjs "$config" gemma3:4b "enterprise refunds"
```

In PowerShell set `$env:KNOLO_OLLAMA_LOCAL_MODEL='gemma3:4b'` before the
test command. The [fixture generator](../google_adk_python/prepare-fixture.mjs)
writes a sample config and audit directory. Use only trusted configurations
and data you can share with the local model. No model is pulled by this code.

## Reading the result

The CLI prints JSON. A match contains the original excerpt, for example
"Annual enterprise refunds are available within 30 days.", alongside
the source identifiers. A valid abstention or empty search returns
`{"evidence":null}`. Errors exit nonzero. No inference request is made
for empty results or unmatched receipt metadata.

Only the query and excerpt strings are included in the model prompt.
The [Ollama generate API](https://docs.ollama.com/api/generate) gets a
bounded integer schema. Redirects are disabled. The client also checks the
response itself before using the index. Treat excerpt text as untrusted
data. A model can still choose an irrelevant hit. Matching the receipt
metadata checks consistency within this result, not independent proof of
authenticity or a guarantee that the selected passage answers the question.
