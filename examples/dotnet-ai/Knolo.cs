#:package ModelContextProtocol.Core@2.4.1
#:property PublishAot=false

using System.Text.Json;
using Microsoft.Extensions.AI;
using ModelContextProtocol.Client;

// Run from the repository root with the sample config from prepare-fixture.mjs.
if (args.Length != 1 || !File.Exists(args[0]))
{
    Console.Error.WriteLine("Provide the path to the prepared knolo-mcp.json fixture.");
    return 2;
}

var server = Path.GetFullPath("packages/mcp/bin/knolo-mcp.mjs");
if (!File.Exists(server))
{
    Console.Error.WriteLine("Run the example from the knolo-core repository root.");
    return 2;
}

using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
var ct = timeout.Token;
var transport = new StdioClientTransport(new()
{
    Command = "node",
    Arguments = [server, "--config", Path.GetFullPath(args[0])],
    InheritEnvironmentVariables = false,
    EnvironmentVariables = StdioClientTransportOptions.GetDefaultEnvironmentVariables(),
});
await using var client = await McpClient.CreateAsync(transport, cancellationToken: ct);

// McpClientTool implements AIFunction. Offer only this host's four read tools,
// even if a mount also exposes optional graph tools.
string[] names = ["knolo_status", "knolo_verify", "knolo_search", "knolo_get"];
var tools = (await client.ListToolsAsync(cancellationToken: ct))
    .ToDictionary(tool => tool.Name, StringComparer.Ordinal);
var options = new ChatOptions { Tools = [.. names.Select(name => tools[name])] };

// Exercise the same functions a chat client would see, without calling a model.
async Task<JsonElement> Call(string name, AIFunctionArguments arguments)
{
    var function = options.Tools!.OfType<AIFunction>().Single(f => f.Name == name);
    var result = await function.InvokeAsync(arguments, ct);
    if (result is not JsonElement envelope ||
        envelope.ValueKind != JsonValueKind.Object ||
        (envelope.TryGetProperty("isError", out var error) && error.GetBoolean()) ||
        !envelope.TryGetProperty("structuredContent", out var body))
    {
        throw new InvalidDataException($"{name} failed or returned no structured result.");
    }

    return body;
}

var status = await Call("knolo_status", new());
var mount = status.GetProperty("mounts").EnumerateArray().Single();
var imageId = mount.GetProperty("imageId").GetString();
var root = mount.GetProperty("stateRoot").GetString();
var verified = await Call("knolo_verify", new() { ["imageId"] = imageId });
if (imageId != "support-policy" || string.IsNullOrEmpty(root) ||
    mount.GetProperty("status").GetString() != "ready" ||
    !verified.GetProperty("results").EnumerateArray().Single().GetProperty("valid").GetBoolean())
{
    throw new InvalidDataException("Expected a ready, verified support-policy mount.");
}

var search = await Call("knolo_search", new() { ["query"] = "enterprise refunds" });
var hit = search.GetProperty("hits").EnumerateArray().Single();
var receipt = search.GetProperty("receipts").EnumerateArray().Single();
var receiptId = hit.GetProperty("receiptId").GetString();
if (hit.GetProperty("imageId").GetString() != imageId ||
    hit.GetProperty("stateRoot").GetString() != root ||
    receiptId?.StartsWith("qr_", StringComparison.Ordinal) != true ||
    receipt.GetProperty("receiptId").GetString() != receiptId ||
    receipt.GetProperty("stateRoot").GetString() != root)
{
    throw new InvalidDataException("Search hit and receipt must refer to the same pinned image.");
}

// Passing the state root guards against reading a different revision after a reload.
var read = await Call("knolo_get", new()
{
    ["imageId"] = imageId,
    ["objectId"] = hit.GetProperty("objectId").GetString(),
    ["stateRoot"] = root,
});
var content = read.GetProperty("content").GetString();
if (content != "Annual enterprise refunds are available within 30 days." ||
    content != hit.GetProperty("excerpt").GetString())
{
    throw new InvalidDataException("The retrieved object did not match the sample hit.");
}

var empty = await Call("knolo_search", new() { ["query"] = "volcanoes" });
if (empty.GetProperty("hits").GetArrayLength() != 0)
{
    throw new InvalidDataException("An unrelated query should have no matches.");
}

Console.WriteLine(JsonSerializer.Serialize(new { imageId, receiptId, tools = names, modelCalled = false }));
return 0;
