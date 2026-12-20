using System.Text.Json.Serialization;

namespace EPack.Api.Contracts;

public sealed class ChatRequest
{
    [JsonPropertyName("message")]
    public required string Message { get; init; }

    [JsonPropertyName("history")]
    public IReadOnlyList<ChatHistoryMessage> History { get; init; } = Array.Empty<ChatHistoryMessage>();
}

public sealed class ChatHistoryMessage
{
    [JsonPropertyName("role")]
    public required string Role { get; init; }

    [JsonPropertyName("content")]
    public required string Content { get; init; }
}

public sealed class ChatResponse
{
    [JsonPropertyName("reply")]
    public required string Reply { get; init; }

    [JsonPropertyName("actions")]
    public IReadOnlyList<ChatAction> Actions { get; init; } = Array.Empty<ChatAction>();
}

public sealed class ChatAction
{
    [JsonPropertyName("label")]
    public required string Label { get; init; }

    [JsonPropertyName("href")]
    public required string Href { get; init; }
}
