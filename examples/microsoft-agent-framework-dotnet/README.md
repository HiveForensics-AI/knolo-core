# Native .NET Agent Framework with verified Knolo evidence

This Lane 2 example extends Knolo's
[Microsoft Agent Framework integration](../../docs/integrations/microsoft-agent-framework.md)
with a native C# `AIFunction`, a real `ChatClientAgent` tool loop and a check that
withholds evidence text until its receipt replays successfully. The existing
Python example remains the starting point for Python applications.

A local operations assistant retrieves a synthetic restart procedure. The
framework invokes `knolo_verified_search`, which searches the pinned image over
MCP stdio, exports a caller-redacted receipt, verifies it, checks the result's
subject and reads the authorized objects. It compares the returned text with the
corresponding byte ranges projected by Knolo's kernel from the pinned image.
Only then does it return quotes and a portable citation to the model provider.

## Run

Requirements: .NET 10 SDK, Node.js 20 or newer and npm. From the repository root:

```sh
npm ci --workspace @knolo/core --workspace @knolo/tools --workspace @knolo/cli --workspace @knolo/mcp
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
dotnet restore examples/microsoft-agent-framework-dotnet/Knolo.Agent.csproj --locked-mode --configfile examples/microsoft-agent-framework-dotnet/NuGet.Config
dotnet build examples/microsoft-agent-framework-dotnet/Knolo.Agent.csproj --no-restore --configuration Release
node --test examples/microsoft-agent-framework-dotnet/smoke.mjs
```

Expected: 19 tests pass.

The smoke uses the actual .NET SDKs, MCP server, CLI and V5 kernel. A deterministic
`IChatClient` requests the function and receives its result through the framework.
It asserts two provider calls and checks that only the verified function is
exposed. No cloud credentials, hosted model or query service are required.
The Node subprocesses run with a test guard that rejects HTTP/fetch/TCP/TLS
connections. Installing dependencies remains a separate network step.

The [workflow](../../.github/workflows/dotnet-agent.yml) runs the smoke on Ubuntu,
Windows and Intel macOS. NuGet versions and transitive content hashes are pinned
in [packages.lock.json](packages.lock.json); CI restores in locked mode.

## Reuse the function with your provider

[VerifiedEvidenceTool.cs](VerifiedEvidenceTool.cs) exposes `AsFunction()` and
`CreateAgent(IChatClient)`. A host can provide its own configured `IChatClient`:

```csharp
var evidence = new VerifiedEvidenceTool(mcpClient, settings);
var agent = evidence.CreateAgent(yourChatClient);
var response = await agent.RunAsync("What approval is needed before a restart?");
```

`mcpClient` is an official MCP C# SDK client connected to the local pinned Knolo
server. [Program.cs](Program.cs) shows its stdio setup and disposal.
[KnoloSettings.cs](KnoloSettings.cs) loads host-controlled settings: an absolute
MCP config path, checkout path, Node executable and receipt output directory.
This bounded example requires exactly one mount with a SHA-256 pin, stateRoot,
policy and principal. It supports text chunks, a four-hit limit and a 4096-byte
query limit. It requires full authorization and a complete lexical match.

The agent receives either:

- `status: "verified"`, exact object spans, quote text, receipt ID and a
  `knolo-verified-answer-v1` citation; or
- `status: "unavailable"`, a stable reason code, no quotes and no citation.

Receipt bundles are retained in unique subdirectories of the host's receipt
directory for offline review. Absolute storage paths and subprocess diagnostics
are excluded from model results. `--redact` removes caller identity, while query
text remains in the receipt. Apply the host's normal retention and access rules
to the audit and receipt directories.

## Verification boundary

1. `knolo_search` must succeed and return one receipt for the configured mount.
2. `knolo receipt export --redact` and `receipt verify` must succeed. The report
   must say `record-and-replay`, `allow`, and match the configured pins and
   principal.
3. Each returned object/range must occur exactly once in the verified receipt.
   Image ID, stateRoot, receipt ID, planRoot and resultRoot must agree.
4. [project-evidence.mjs](project-evidence.mjs) reuses `@knolo/core` to verify the
   bundle against the image, bind the normalized requested query and decode the
   cited chunk spans as strict UTF-8. This avoids implementing a second V5 parser
   in C#.
5. `knolo_get` must return the same object, range, root and text as that verified
   projection. Search excerpts are never forwarded directly.
6. `receipt cite` re-verifies the image after the reads. Its exact bundle digest
   and image pins must match before any quote is returned to the provider.

The host controls the MCP executable, checkout, CLI, config and trust pins.
Verification establishes consistency with that local image and authorization
policy. Bundles are unsigned; they do not authenticate an issuer or prove that
an event occurred. Retrieved text may still contain incorrect or adversarial
instructions. The host owns model configuration, prompt handling and output
decisions. A receipt does not establish claim truth.

Each retrieval has a 90-second deadline. CLI commands have a 30-second deadline,
use argument lists without a shell and terminate their process tree on timeout.
Caller cancellation propagates. The demo has a 120-second overall deadline and
disposes its MCP client. Failed retrievals return no evidence text.

## Regression cases

The suite covers a successful native function loop, a separately verified
portable receipt and rejection of:

- Denied policy, audit-storage failure, no match and incomplete lexical matches.
- A valid receipt for another query, changed receipt or changed image.
- Unrelated objects, stale roots, wrong receipt IDs and malformed ranges.
- Error-flagged responses containing otherwise plausible data.
- Same-length replacement text returned by `knolo_get`.

It also checks that poisoned search excerpts are ignored and that query
whitespace/Unicode normalization remains compatible with the MCP service.

The partial-authorization test deliberately constructs a mixed-kind replay
fixture after a real search. The CLI independently verifies it as `ok: true`
with `decision: "partial"`; the host must still withhold all context. Ordinary
MCP text searches use `kind: "chunk"`. This fixture does not imply namespace
filters or per-object authorization features in the current MCP service.

All data is synthetic. Adversarial transport code lives under [test/](test/proxy.mjs)
and starts the real local MCP server. Each test gets a fresh temporary fixture.

## Inspect a demonstration manually

Choose a new absolute directory and run:

```sh
node examples/microsoft-agent-framework-dotnet/prepare-fixture.mjs /absolute/new-demo-directory
dotnet examples/microsoft-agent-framework-dotnet/bin/Release/net10.0/Knolo.Agent.dll --config /absolute/new-demo-directory/allow/knolo-mcp.json --repo /absolute/knolo-core --node /absolute/path/to/node --receipts /absolute/new-demo-directory/receipts --query "restart approval"
```

Use native absolute paths on Windows, including `node.exe`. The response contains
the synthetic restart quote and its citation. Each successful run retains a
`receipt.bundle.json`; inspect it with the existing
[receipt verify/cite workflow](../../docs/guides/receipt-bundle.md).

## SDK references

- [Microsoft Agent Framework: local MCP tools](https://learn.microsoft.com/en-us/agent-framework/agents/tools/local-mcp-tools?pivots=programming-language-csharp).
- [Microsoft.Agents.AI 1.29.0](https://www.nuget.org/packages/Microsoft.Agents.AI/1.29.0).
- [Official MCP C# SDK 2.4.1](https://www.nuget.org/packages/ModelContextProtocol/2.4.1).

The example uses the repository's Apache-2.0 license. SDKs retain their respective
licenses. No format or public Knolo package API changes are required.
