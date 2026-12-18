using System.Text.Json;
using System.Text.RegularExpressions;

namespace Knolo.AgentExample;

public sealed record KnoloSettings(
    string ConfigPath, string Repository, string Node, string ReceiptDirectory,
    string ImageId, string ImagePath, string ByteSha256, string StateRoot, string Principal)
{
    public static KnoloSettings Load(string config, string repository, string node, string receipts)
    {
        foreach (var path in new[] { config, repository, node, receipts })
        {
            if (!Path.IsPathFullyQualified(path)) throw new ArgumentException("Host paths must be absolute.");
        }
        if (!File.Exists(node) || !File.Exists(config) ||
            !File.Exists(Path.Combine(repository, "packages/cli/bin/knolo.mjs")))
            throw new ArgumentException("A local Node executable, MCP config and Knolo checkout are required.");
        using var document = JsonDocument.Parse(File.ReadAllBytes(config));
        var root = document.RootElement;
        var mounts = root.GetProperty("mounts");
        if (mounts.GetArrayLength() != 1) throw new ArgumentException("This example requires exactly one pinned mount.");
        var mount = mounts[0];
        var image = Required(mount, "path");
        var policy = Required(mount, "policyPath");
        if (!Path.IsPathFullyQualified(image) || !Path.IsPathFullyQualified(policy) ||
            !Path.IsPathFullyQualified(Required(root, "auditDir")))
            throw new ArgumentException("Mount, policy and audit paths must be absolute.");
        var digest = Required(mount, "sha256");
        var stateRoot = Required(mount, "stateRoot");
        if (!Regex.IsMatch(digest, @"\A[a-f0-9]{64}\z") ||
            !Regex.IsMatch(stateRoot, @"\Asha256-[a-f0-9]{64}\z"))
            throw new ArgumentException("The mount requires exact SHA-256 and stateRoot pins.");
        return new(config, repository, node, receipts, Required(mount, "id"), image,
            digest, stateRoot, Required(mount, "principal"));
    }

    internal static string Required(JsonElement value, string property) =>
        value.GetProperty(property).GetString() is { Length: > 0 } text && !string.IsNullOrWhiteSpace(text)
            ? text : throw new InvalidDataException($"Missing {property}.");
}
