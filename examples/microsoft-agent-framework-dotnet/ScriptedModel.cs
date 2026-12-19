using System.Text.Json;
using Microsoft.Extensions.AI;

namespace Knolo.AgentExample;

/// <summary>A deterministic test provider. The real framework executes its function request.</summary>
internal sealed class ScriptedModel(string query) : IChatClient
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    public int Calls { get; private set; }
    public EvidenceResult? Observed { get; private set; }

    public Task<ChatResponse> GetResponseAsync(IEnumerable<ChatMessage> messages,
        ChatOptions? options = null, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        Calls++;
        if (options?.Tools is not { Count: 1 } tools || tools[0].Name != VerifiedEvidenceTool.Name)
            throw new InvalidOperationException("The agent must expose only the verified evidence function.");
        if (Calls == 1)
        {
            var call = new FunctionCallContent("evidence-call", VerifiedEvidenceTool.Name,
                new Dictionary<string, object?> { ["query"] = query });
            return Task.FromResult(new ChatResponse(new ChatMessage(ChatRole.Assistant, [call]))
            { FinishReason = ChatFinishReason.ToolCalls });
        }
        if (Calls != 2) throw new InvalidOperationException("Unexpected agent tool loop.");
        var result = messages.SelectMany(message => message.Contents).OfType<FunctionResultContent>().Single();
        Observed = JsonSerializer.Deserialize<EvidenceResult>(JsonSerializer.Serialize(result.Result, Json), Json)
            ?? throw new InvalidOperationException("Missing evidence result.");
        if (Observed.Status != "verified" &&
            (Observed.Quotes.Count != 0 || Observed.Citation is not null || Observed.ReceiptId is not null))
            throw new InvalidOperationException("Rejected evidence reached the provider.");
        var answer = Observed.Status == "verified"
            ? string.Join("\n", Observed.Quotes.Select(quote => quote.Text))
            : "No verified evidence is available for this request.";
        return Task.FromResult(new ChatResponse(new ChatMessage(ChatRole.Assistant, answer))
        { FinishReason = ChatFinishReason.Stop });
    }

    public IAsyncEnumerable<ChatResponseUpdate> GetStreamingResponseAsync(IEnumerable<ChatMessage> messages,
        ChatOptions? options = null, CancellationToken cancellationToken = default) =>
        throw new NotSupportedException("This deterministic smoke uses non-streaming responses.");

    public object? GetService(Type serviceType, object? serviceKey = null) =>
        serviceKey is null && serviceType.IsInstanceOfType(this) ? this : null;
    public void Dispose() { }
}
