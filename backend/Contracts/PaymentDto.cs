using System.Text.Json.Serialization;
using System.Collections.Generic;

namespace EPack.Api.Contracts;

public sealed class PaymentCreateRequest
{
    [JsonPropertyName("orderId")]
    public required string OrderId { get; init; }

    [JsonPropertyName("orderCode")]
    public required string OrderCode { get; init; }

    [JsonPropertyName("provider")]
    public required string Provider { get; init; }

    [JsonPropertyName("paymentType")]
    public required string PaymentType { get; init; }

    [JsonPropertyName("amount")]
    public decimal Amount { get; init; }

    [JsonPropertyName("transactionRef")]
    public required string TransactionRef { get; init; }

    [JsonPropertyName("returnUrl")]
    public required string ReturnUrl { get; init; }
}

public sealed class PaymentCreateResponse
{
    [JsonPropertyName("payUrl")]
    public required string PayUrl { get; init; }

    [JsonPropertyName("transactionRef")]
    public required string TransactionRef { get; init; }

    [JsonPropertyName("amount")]
    public decimal Amount { get; init; }
}

public sealed class PaymentCallbackRequest
{
    [JsonPropertyName("transactionRef")]
    public required string TransactionRef { get; init; }

    [JsonPropertyName("amount")]
    public decimal Amount { get; init; }

    [JsonPropertyName("provider")]
    public required string Provider { get; init; }

    [JsonPropertyName("resultCode")]
    public int? ResultCode { get; init; }

    [JsonPropertyName("vnp_ResponseCode")]
    public string? VnpResponseCode { get; init; }

    [JsonPropertyName("signature")]
    public string? Signature { get; init; }

    [JsonPropertyName("rawParameters")]
    public IReadOnlyDictionary<string, string> RawParameters { get; init; } =
        new Dictionary<string, string>();
}

public sealed class PaymentVerificationResponse
{
    [JsonPropertyName("isValid")]
    public bool IsValid { get; init; }

    [JsonPropertyName("isSuccess")]
    public bool IsSuccess { get; init; }
}
