using System.Diagnostics;
using System.Text.Json;

namespace Knolo.AgentExample;

internal sealed class EvidenceRejectedException(string code) : Exception(code)
{
    public string Code { get; } = code;
}

internal sealed class NodeReceiptCli(KnoloSettings settings)
{
    public async Task<JsonElement> RunAsync(CancellationToken cancellationToken, params string[] arguments)
        => await RunScriptAsync(Path.Combine(settings.Repository, "packages/cli/bin/knolo.mjs"),
            ["receipt", .. arguments], cancellationToken);

    public async Task<JsonElement> ProjectAsync(string bundle, string query, CancellationToken cancellationToken)
        => await RunScriptAsync(Path.Combine(settings.Repository, "examples/microsoft-agent-framework-dotnet/project-evidence.mjs"),
            [bundle, settings.ImagePath, query, settings.ByteSha256, settings.StateRoot, settings.Principal, settings.ImageId], cancellationToken);

    private async Task<JsonElement> RunScriptAsync(string script, string[] arguments, CancellationToken cancellationToken)
    {
        var start = new ProcessStartInfo(settings.Node)
        {
            UseShellExecute = false,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            WorkingDirectory = settings.Repository,
        };
        start.ArgumentList.Add(script);
        foreach (var argument in arguments) start.ArgumentList.Add(argument);
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        deadline.CancelAfter(TimeSpan.FromSeconds(30));
        using var process = new Process { StartInfo = start };
        process.Start();
        try
        {
            var stdout = process.StandardOutput.ReadToEndAsync(deadline.Token);
            var stderr = process.StandardError.ReadToEndAsync(deadline.Token);
            await process.WaitForExitAsync(deadline.Token);
            var output = await stdout;
            await stderr;
            if (process.ExitCode != 0 || output.Length > 1_048_576)
                throw new EvidenceRejectedException("RECEIPT_REJECTED");
            using var document = JsonDocument.Parse(output);
            return document.RootElement.Clone();
        }
        finally
        {
            if (!process.HasExited)
            {
                process.Kill(entireProcessTree: true);
                using var cleanup = new CancellationTokenSource(TimeSpan.FromSeconds(5));
                await process.WaitForExitAsync(cleanup.Token);
            }
        }
    }
}
