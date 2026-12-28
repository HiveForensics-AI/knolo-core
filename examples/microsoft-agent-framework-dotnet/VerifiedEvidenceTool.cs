using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Agents.AI;
using Microsoft.Extensions.AI;
using ModelContextProtocol;
using ModelContextProtocol.Client;

namespace Knolo.AgentExample;

public sealed record EvidenceQuote(string ObjectId, string Text, int Start, int End);
public sealed record EvidenceResult(string Status, string? Reason, IReadOnlyList<EvidenceQuote> Quotes,
    string? ReceiptId, JsonElement? Citation)
{
    public static EvidenceResult Unavailable(string reason) => new("unavailable", reason, [], null, null);
}

/// <summary>The host controls the config and local executables. Knolo owns receipt verification.</summary>
public sealed class VerifiedEvidenceTool(McpClient client, KnoloSettings settings)
{
    public const string Name = "knolo_verified_search";
    private readonly NodeReceiptCli _cli = new(settings);

    public AIFunction AsFunction() => AIFunctionFactory.Create(RetrieveAsync, Name,
        "Retrieve local knowledge with a replayed receipt. Unavailable results contain no evidence text.");

    public ChatClientAgent CreateAgent(IChatClient model) => new(model,
        name: "KnoloEvidenceAgent", instructions:
        "Use knolo_verified_search for local knowledge. Cite only verified results. " +
        "If evidence is unavailable, say so. A receipt does not prove that a claim is true.",
        tools: [AsFunction()]);

    public async Task<EvidenceResult> RetrieveAsync(string query, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(query) || Encoding.UTF8.GetByteCount(query) > 4096)
            return EvidenceResult.Unavailable("INVALID_QUERY");
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        deadline.CancelAfter(TimeSpan.FromSeconds(90));
        var token = deadline.Token;
        try
        {
            var search = await CallAsync("knolo_search", new() { ["query"] = query, ["limit"] = 4 }, token);
            var hits = search.GetProperty("hits");
            if (hits.GetArrayLength() == 0) return EvidenceResult.Unavailable("NO_MATCH");
            Require(hits.GetArrayLength() <= 4);
            var receipts = search.GetProperty("receipts");
            Require(receipts.GetArrayLength() == 1);
            var receiptId = Text(receipts[0], "receiptId");
            Require(Regex.IsMatch(receiptId, @"\Aqr_[a-f0-9]{24}\z"));
            var directory = Path.Combine(settings.ReceiptDirectory, Guid.NewGuid().ToString("N"));
            if (OperatingSystem.IsWindows()) Directory.CreateDirectory(directory);
            else Directory.CreateDirectory(directory, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
            var bundlePath = Path.Combine(directory, "receipt.bundle.json");
            await _cli.RunAsync(token, "export", receiptId, "--config", settings.ConfigPath, "--redact", "--out", bundlePath);
            var verified = await _cli.RunAsync(token, "verify", bundlePath, "--pack", settings.ImagePath);
            Require(verified.GetProperty("ok").ValueKind == JsonValueKind.True &&
                Text(verified, "integrity") == "record-and-replay" &&
                Text(verified, "receiptId") == receiptId && Text(verified, "principal") == settings.Principal &&
                Text(verified, "byteSha256") == settings.ByteSha256 && Text(verified, "stateRoot") == settings.StateRoot);
            if (Text(verified, "decision") != "allow") return EvidenceResult.Unavailable("POLICY_NOT_ALLOW");
            using var document = JsonDocument.Parse(await File.ReadAllBytesAsync(bundlePath, token));
            var receipt = document.RootElement.GetProperty("receipt");
            Require(Text(receipt, "imageId") == settings.ImageId);
            if (Text(receipt, "match") != "all") return EvidenceResult.Unavailable("MATCH_NOT_ALL");
            var replay = receipt.GetProperty("queryResult");
            var returned = receipt.GetProperty("returned");
            Require(returned.GetArrayLength() == hits.GetArrayLength());
            var spans = returned.EnumerateArray().Select(Span).ToHashSet();
            Require(spans.Count == hits.GetArrayLength());
            var projection = await _cli.ProjectAsync(bundlePath, query, token);
            Require(projection.GetProperty("ok").ValueKind == JsonValueKind.True);
            var verifiedText = projection.GetProperty("quotes").EnumerateArray()
                .ToDictionary(Span, quote => Text(quote, "text"));
            var quotes = new List<EvidenceQuote>();
            foreach (var hit in hits.EnumerateArray())
            {
                var span = Span(hit);
                Require(Text(hit, "imageId") == settings.ImageId && Text(hit, "stateRoot") == settings.StateRoot &&
                    Text(hit, "receiptId") == receiptId && Text(hit, "planRoot") == Text(replay, "planRoot") &&
                    Text(hit, "resultRoot") == Text(replay, "resultRoot") && spans.Remove(span));
                var got = await CallAsync("knolo_get", new()
                {
                    ["imageId"] = settings.ImageId,
                    ["objectId"] = span.ObjectId,
                    ["stateRoot"] = settings.StateRoot,
                    ["start"] = span.Start,
                    ["end"] = span.End,
                }, token);
                Require(Text(got, "imageId") == settings.ImageId && Text(got, "stateRoot") == settings.StateRoot &&
                    Text(got, "kind") == "chunk" && Span(got) == span);
                var content = Text(got, "content");
                Require(Encoding.UTF8.GetByteCount(content) == span.End - span.Start &&
                    verifiedText.TryGetValue(span, out var expectedText) && content == expectedText);
                quotes.Add(new(span.ObjectId, content, span.Start, span.End));
            }
            // cite re-verifies the image after reads, and hashes the exact bundle bytes.
            var citation = await _cli.RunAsync(token, "cite", bundlePath, "--pack", settings.ImagePath);
            var digest = Convert.ToHexString(SHA256.HashData(await File.ReadAllBytesAsync(bundlePath, token))).ToLowerInvariant();
            Require(Text(citation, "version") == "knolo-verified-answer-v1" &&
                Text(citation, "bundleSha256") == "sha256-" + digest &&
                Text(citation.GetProperty("pack"), "byteSha256") == settings.ByteSha256 &&
                Text(citation.GetProperty("pack"), "stateRoot") == settings.StateRoot);
            return new("verified", null, quotes, receiptId, citation);
        }
        catch (EvidenceRejectedException error) { return EvidenceResult.Unavailable(error.Code); }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        { return EvidenceResult.Unavailable("TIMEOUT"); }
        catch (Exception error) when (error is McpException or JsonException or IOException or
            InvalidOperationException or FormatException or KeyNotFoundException or System.ComponentModel.Win32Exception)
        { return EvidenceResult.Unavailable("EVIDENCE_UNAVAILABLE"); }
    }

    private async Task<JsonElement> CallAsync(string name, Dictionary<string, object?> arguments, CancellationToken token)
    {
        var result = await client.CallToolAsync(name, arguments, cancellationToken: token);
        if (result.IsError == true) throw new EvidenceRejectedException("MCP_REJECTED");
        if (result.StructuredContent is not JsonElement body || body.ValueKind != JsonValueKind.Object)
            throw new EvidenceRejectedException("MALFORMED_RESPONSE");
        return body;
    }

    private static string Text(JsonElement value, string property) => KnoloSettings.Required(value, property);
    private static (string ObjectId, int Start, int End) Span(JsonElement value) =>
        (Text(value, "objectId"), value.GetProperty("start").GetInt32(), value.GetProperty("end").GetInt32());
    private static void Require(bool value)
    {
        if (!value) throw new EvidenceRejectedException("SUBJECT_MISMATCH");
    }
}
