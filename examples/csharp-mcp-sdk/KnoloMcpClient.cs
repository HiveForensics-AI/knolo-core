// Official C# MCP SDK (ModelContextProtocol) stdio client mounting a pinned
// local Knolo Knowledge Image via @knolo/mcp@0.2.6.
// Requires: dotnet add package ModelContextProtocol --prerelease

using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using ModelContextProtocol.Client;

namespace Knolo.Examples.CSharpMcp;

public static class KnoloMcpClientExample
{
    public static StdioClientTransportOptions CreateTransportOptions(string knoloConfigPath)
    {
        if (string.IsNullOrWhiteSpace(knoloConfigPath) || !Path.IsPathRooted(knoloConfigPath))
        {
            throw new ArgumentException(
                "knoloConfigPath must be an absolute path so @knolo/mcp fails closed.",
                nameof(knoloConfigPath)
            );
        }

        return new StdioClientTransportOptions
        {
            Name = "knolo",
            Command = "npx",
            Arguments = new[] { "-y", "@knolo/mcp@0.2.6", "--config", knoloConfigPath },
        };
    }

    public static async Task RunAsync(string knoloConfigPath, string imageId, string query, CancellationToken ct = default)
    {
        var transport = new StdioClientTransport(CreateTransportOptions(knoloConfigPath));
        await using var client = await McpClientFactory.CreateAsync(transport, cancellationToken: ct);

        var tools = await client.ListToolsAsync(cancellationToken: ct);
        Console.WriteLine($"Connected to Knolo MCP server with {tools.Count} tools.");

        var result = await client.CallToolAsync(
            "knolo_search",
            new Dictionary<string, object?>
            {
                ["imageId"] = imageId,
                ["query"] = query,
                ["limit"] = 3,
            },
            cancellationToken: ct
        );
        Console.WriteLine(result);
    }
}
