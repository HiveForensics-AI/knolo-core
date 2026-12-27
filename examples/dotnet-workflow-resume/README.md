# Resume a Knolo citation in Microsoft Agent Framework

A desk submits a receipt for review. The reviewer returns after the original process has exited. A different receipt from the same Knowledge Image can pass verification too. Which one was the desk waiting for?

This .NET 10 example uses a Microsoft Agent Framework `RequestPort` and `FileSystemJsonCheckpointStore`. Each process runs the local `knolo receipt cite` command, which verifies the bundle against the image. The first process checkpoints the expected `bundleSha256` on the pending request. The second process restores that request and sends a response to the workflow only when the freshly verified citation has the same digest. No model, MCP daemon, registry or API key is needed at runtime.

## Run the offline test

From the repository root, use Node.js 20 or later, npm, and the .NET 10 SDK. Install and restore dependencies once. The workflow package is pinned in [ReceiptResume.csproj](ReceiptResume.csproj).

```sh
npm ci --ignore-scripts --workspace @knolo/core --workspace @knolo/tools --workspace @knolo/exchange --workspace @knolo/cli
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools --workspace @knolo/exchange
dotnet restore examples/dotnet-workflow-resume
dotnet build examples/dotnet-workflow-resume -c Release --no-restore
node --test examples/dotnet-workflow-resume/smoke.mjs
```

The [test](smoke.mjs) exports a fresh query for `refunds` from the [Glama image](../glama/README.md). It separately verifies the [CI receipt](../ci-receipt-verify/README.md) against that same image and compares the pins. Every pause and resume launches a new .NET process.

| Trial                                            | Expected outcome                                        |
| ------------------------------------------------ | ------------------------------------------------------- |
| Pause with the fresh query                       | A recoverable checkpoint exists on disk.                |
| Resume with the valid CI receipt                 | Exit 3. The pending request stays open.                 |
| Resume with a missing file                       | Exit 1. No citation is emitted.                         |
| Move the original bundle to a new path and retry | Exit 0. The output matches the original Knolo citation. |
| Try the completed request again                  | Exit 1. The saved output is unchanged.                  |

## Try the two processes separately

After building, run these commands from the repository root. Use a new state directory for each exercise. You can close the terminal between the commands.

```sh
dotnet examples/dotnet-workflow-resume/bin/Release/net10.0/ReceiptResume.dll pause .review-state examples/ci-receipt-verify/query.receipt.json examples/glama/demo.v5
dotnet examples/dotnet-workflow-resume/bin/Release/net10.0/ReceiptResume.dll resume .review-state examples/ci-receipt-verify/query.receipt.json examples/glama/demo.v5
```

The host writes the final JSON to `completed.json` before printing it. If the terminal closes after that write, read the file. Subsequent resumes refuse to emit it again. Keep the state directory private, use a single writer, and exclude it from version control. It is disposable after this exercise.

## Boundaries

- The [workflow](Program.cs) persists the pending digest and framework bookkeeping. The receipt, pack, raw query and original paths are not inputs to the checkpoint. Supply the exact receipt bytes again. Reformatting a JSON file changes its citation digest.
- The local checkout, checkpoint store and selected input files must be trusted. No remote action, durable message broker or transactional payment is involved. A completed file does not establish exactly-once delivery to an external consumer.
- A receipt checks retrieval integrity and authorization. Its existence says nothing about the truth of the underlying claim. An operator still chooses the intended request at pause time.

See the [Knolo verified-answer guide](../../docs/guides/verified-answer.md) and [Microsoft workflow checkpoints](https://learn.microsoft.com/en-us/agent-framework/workflows/checkpoints).
