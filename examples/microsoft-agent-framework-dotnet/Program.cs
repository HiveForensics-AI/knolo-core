using System.Text.Json;
using Knolo.AgentExample;
using ModelContextProtocol.Client;

try
{
    var arguments = new Dictionary<string, string>();
    var allowed = new HashSet<string> { "--config", "--repo", "--node", "--receipts", "--query", "--server" };
    for (var index = 0; index < args.Length; index += 2)
    {
        if (!allowed.Contains(args[index]) || index + 1 >= args.Length || !arguments.TryAdd(args[index], args[index + 1]))
            throw new ArgumentException("Pass unique --config, --repo, --node, --receipts, --query pairs; --server is optional.");
    }
    var settings = KnoloSettings.Load(arguments["--config"], arguments["--repo"], arguments["--node"], arguments["--receipts"]);
    var server = arguments.GetValueOrDefault("--server", Path.Combine(settings.Repository, "packages/mcp/bin/knolo-mcp.mjs"));
    if (!Path.IsPathFullyQualified(server) || !File.Exists(server)) throw new ArgumentException("The MCP script must be an absolute local file.");
    using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(120));
    await using var client = await McpClient.CreateAsync(new StdioClientTransport(new()
    {
        Name = "knolo-local",
        Command = settings.Node,
        Arguments = [server, "--config", settings.ConfigPath],
        WorkingDirectory = settings.Repository,
    }), cancellationToken: deadline.Token);
    var tool = new VerifiedEvidenceTool(client, settings);
    using var model = new ScriptedModel(arguments["--query"]);
    var agent = tool.CreateAgent(model);
    var answer = await agent.RunAsync("Find local evidence for: " + arguments["--query"], cancellationToken: deadline.Token);
    if (model.Calls != 2 || model.Observed is null) throw new InvalidOperationException("The agent did not execute the tool loop.");
    Console.WriteLine(JsonSerializer.Serialize(new
    {
        framework = "Microsoft.Agents.AI",
        provider = "scripted",
        providerCalls = model.Calls,
        evidence = model.Observed,
        answer = answer.Text,
    }, new JsonSerializerOptions(JsonSerializerDefaults.Web) { WriteIndented = true }));
}
catch (Exception error) when (error is not OutOfMemoryException)
{
    // Setup diagnostics are kept separate from evidence returned to a model.
    Console.Error.WriteLine("Knolo agent failed. Check the local executables, pinned config and dependency builds.");
    Environment.ExitCode = 1;
}
