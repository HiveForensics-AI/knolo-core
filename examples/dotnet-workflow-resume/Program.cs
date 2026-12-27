using System.Diagnostics;
using System.Text.Json;
using Microsoft.Agents.AI.Workflows;
using Microsoft.Agents.AI.Workflows.Checkpointing;

if (args is not [("pause" or "resume"), _, _, _])
{
    Console.Error.WriteLine("Usage: ReceiptResume pause|resume STATE_DIR RECEIPT PACK");
    return 2;
}

try
{
    using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(45));
    return await ExecuteAsync(args[0] == "pause", Path.GetFullPath(args[1]),
        Path.GetFullPath(args[2]), Path.GetFullPath(args[3]), deadline.Token);
}
catch (Exception error)
{
    Console.Error.WriteLine($"No citation emitted. {error.Message}");
    return 1;
}

static async Task<int> ExecuteAsync(bool pause, string folder, string receipt, string image, CancellationToken token)
{
    var marker = Path.Combine(folder, "pending.json");
    var done = Path.Combine(folder, "completed.json");
    if (pause ? Directory.Exists(folder) : !File.Exists(marker))
        throw new InvalidOperationException(pause ? "Use a new state directory." : "No pending checkpoint.");

    // The CLI verifies the image and the bundle on both sides of the restart.
    // Only the pointer crosses the pause. No query text, path, or receipt body.
    var citation = await CiteAsync(receipt, image, token);
    var directory = Directory.CreateDirectory(folder);
    using var store = new FileSystemJsonCheckpointStore(directory);
    if (pause && File.Exists(marker)) throw new InvalidOperationException("A checkpoint already exists.");
    if (File.Exists(done)) throw new InvalidOperationException("Already completed.");
    var manager = CheckpointManager.CreateJson(store);
    var port = RequestPort.Create<string, string>("evidence");
    Func<string, string> format = verified => JsonSerializer.Serialize(new
    {
        kind = "citation-ready",
        citation = JsonSerializer.Deserialize<JsonElement>(verified)
    });
    var finish = format.BindAsExecutor("handoff");
    var flow = new WorkflowBuilder(port).AddEdge(port, finish).WithOutputFrom(finish).Build();

    await using var run = pause
        ? await InProcessExecution.RunStreamingAsync(flow, citation.Digest, manager, cancellationToken: token)
        : await InProcessExecution.ResumeStreamingAsync(flow,
            JsonSerializer.Deserialize<CheckpointInfo>(File.ReadAllText(marker))!, manager, token);

    bool requested = false, matched = false;
    await foreach (var item in run.WatchStreamAsync(token))
    {
        switch (item)
        {
            case RequestInfoEvent request:
                if (requested || !request.Request.TryGetDataAs<string>(out var expected))
                    throw new InvalidOperationException("Unexpected evidence request.");
                requested = true;
                if (pause) break;
                if (!StringComparer.Ordinal.Equals(expected, citation.Digest))
                {
                    Console.Error.WriteLine("Different receipt. The original checkpoint remains pending.");
                    return 3;
                }
                matched = true;
                await run.SendResponseAsync(request.Request.CreateResponse(citation.Json));
                break;

            case SuperStepCompletedEvent step when pause && requested && step.CompletionInfo?.Checkpoint is { } cp:
                WriteOnce(marker, JsonSerializer.Serialize(cp));
                Console.WriteLine("Paused at the evidence request.");
                return 0;

            case WorkflowOutputEvent output when matched && output.Data is string result:
                WriteOnce(done, result);
                Console.WriteLine(result);
                return 0;

            case WorkflowErrorEvent error:
                throw new InvalidOperationException("Workflow execution failed.", error.Exception);
            case ExecutorFailedEvent:
                throw new InvalidOperationException("Handoff executor failed.");
        }
    }
    throw new InvalidOperationException("Workflow stopped without a checkpoint or citation.");
}

static void WriteOnce(string path, string text)
{
    var temporary = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
    try
    {
        File.WriteAllText(temporary, text);
        File.Move(temporary, path, overwrite: false);
    }
    finally
    {
        File.Delete(temporary);
    }
}

static async Task<(string Digest, string Json)> CiteAsync(string receipt, string image, CancellationToken token)
{
    var cli = Path.GetFullPath("packages/cli/bin/knolo.mjs");
    if (!File.Exists(cli)) throw new FileNotFoundException("Run from the knolo-core checkout root.");
    var start = new ProcessStartInfo("node")
    {
        UseShellExecute = false,
        RedirectStandardOutput = true,
        RedirectStandardError = true,
        ArgumentList = { cli, "receipt", "cite", receipt, "--pack", image }
    };
    using var child = Process.Start(start) ?? throw new InvalidOperationException("Cannot start Node.");
    var stdout = child.StandardOutput.ReadToEndAsync(token);
    var stderr = child.StandardError.ReadToEndAsync(token);
    try
    {
        await child.WaitForExitAsync(token);
    }
    finally
    {
        if (!child.HasExited) child.Kill(entireProcessTree: true);
    }
    await stderr; // Never copy a verifier diagnostic into a checkpoint or answer.
    if (child.ExitCode != 0) throw new InvalidDataException("Knolo could not verify this receipt and image.");
    var json = (await stdout).Trim();
    using var answer = JsonDocument.Parse(json);
    var root = answer.RootElement;
    if (root.GetProperty("version").GetString() != "knolo-verified-answer-v1" ||
        root.GetProperty("bundleSha256").GetString() is not { Length: 71 } digest ||
        !digest.StartsWith("sha256-", StringComparison.Ordinal))
        throw new InvalidDataException("Unrecognized citation.");
    return (digest, json);
}
