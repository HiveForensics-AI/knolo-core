# Trace Knolo retrieval with OpenInference

A host can use this adapter to distinguish a search failure, a receipt replay
failure and a successful search with no matches. It records one OpenInference
`RETRIEVER` span under the agent's current OpenTelemetry context. The smoke
uses an in-memory exporter. No collector, network service or model is needed
after installing dependencies.

## Run from the repository root

Use Node 22 and the workspace versions of `@knolo/core` and `@knolo/tools`.

```sh
npm ci
npm run build -w @knolo/core
npm run build -w @knolo/tools
npm ci --prefix examples/openinference
npm test --prefix examples/openinference
```

The smoke creates two local mounts from the existing support-policy fixture
in a temporary directory. It checks partial results, an empty result, denied
access and a modified second receipt. The last check runs with both a recording
tracer and a no-op tracer.

## Attach to an agent

Pass an OpenTelemetry tracer from the host. Keep the caller and pinned mount
configuration outside the model's tool arguments.

```js
import { KnoloOpenClawService } from '@knolo/tools';
import { createRetriever } from './retriever.mjs';

export async function searchTool(config, caller, tracer) {
  const service = await KnoloOpenClawService.create(config);
  const retrieve = createRetriever({ service, caller, tracer });
  return (query) => retrieve({ query, limit: 3 });
}
```

The tracer uses the active context by default. Pass an explicit parent
context as the second argument to `retrieve` if the host manages context
itself. The host retains ownership of the provider and exporters.

**What a successful span means** — The local service completed the search
and replayed each query receipt, including those with no hits. Replay adds a
local read and verification per mount. The caller receives the original search
result only after all replays succeed. Keep receipt retention long enough for
this step. A receipt checks integrity and does not establish factual truth.

**What leaves the adapter** — On success the span carries the retriever kind,
hit count, number of replayed receipts and a partial-match flag. On failure
it carries the kind and the failed stage (`search` or `replay`). The adapter
propagates the original exception to the host without adding its text or
stack to the span. It omits queries, excerpts, caller details, IDs and paths.
Review any host instrumentation that records inputs or exceptions separately.
