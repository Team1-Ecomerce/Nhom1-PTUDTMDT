using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace EPack.Api.Contracts;

public sealed class RfqDimensionsDto
{
    [JsonPropertyName("length")]
    [Range(0, 2000)]
    public int Length { get; init; }

    [JsonPropertyName("width")]
    [Range(0, 2000)]
    public int Width { get; init; }

    [JsonPropertyName("height")]
    [Range(0, 2000)]
    public int Height { get; init; }
}

public sealed class RfqBidDto
{
    [JsonPropertyName("id")]
    public required string Id { get; init; }

    [JsonPropertyName("supplierId")]
    public required string SupplierId { get; init; }

    [JsonPropertyName("supplierName")]
    public required string SupplierName { get; init; }

    [JsonPropertyName("unitPrice")]
    public decimal UnitPrice { get; init; }

    [JsonPropertyName("leadTimeDays")]
    public int LeadTimeDays { get; init; }

    [JsonPropertyName("notes")]
    public string Notes { get; init; } = string.Empty;
}

public sealed class CreateRfqRequest
{
    [JsonPropertyName("buyerName")]
    [Required]
    public required string BuyerName { get; init; }

    [JsonPropertyName("productId")]
    public string ProductId { get; init; } = string.Empty;

    [JsonPropertyName("productName")]
    [Required]
    public required string ProductName { get; init; }

    [JsonPropertyName("dimensions")]
    [Required]
    public required RfqDimensionsDto Dimensions { get; init; }

    [JsonPropertyName("material")]
    public string Material { get; init; } = string.Empty;

    [JsonPropertyName("finish")]
    public string Finish { get; init; } = string.Empty;

    [JsonPropertyName("quantity")]
    [Range(1, 1000000)]
    public int Quantity { get; init; }

    [JsonPropertyName("removeEpackLogo")]
    public bool RemoveEpackLogo { get; init; }

    [JsonPropertyName("neededBy")]
    public string NeededBy { get; init; } = string.Empty;

    [JsonPropertyName("notes")]
    public string Notes { get; init; } = string.Empty;
}

public sealed class RfqDto
{
    [JsonPropertyName("id")]
    public required string Id { get; init; }

    [JsonPropertyName("buyerName")]
    public required string BuyerName { get; init; }

    [JsonPropertyName("productId")]
    public string ProductId { get; init; } = string.Empty;

    [JsonPropertyName("productName")]
    public required string ProductName { get; init; }

    [JsonPropertyName("dimensions")]
    public required RfqDimensionsDto Dimensions { get; init; }

    [JsonPropertyName("material")]
    public string Material { get; init; } = string.Empty;

    [JsonPropertyName("finish")]
    public string Finish { get; init; } = string.Empty;

    [JsonPropertyName("quantity")]
    public int Quantity { get; init; }

    [JsonPropertyName("removeEpackLogo")]
    public bool RemoveEpackLogo { get; init; }

    [JsonPropertyName("logoRemovalFee")]
    public decimal LogoRemovalFee { get; init; }

    [JsonPropertyName("neededBy")]
    public string NeededBy { get; init; } = string.Empty;

    [JsonPropertyName("notes")]
    public string Notes { get; init; } = string.Empty;

    [JsonPropertyName("status")]
    public required string Status { get; init; }

    [JsonPropertyName("bids")]
    public IReadOnlyList<RfqBidDto> Bids { get; init; } = Array.Empty<RfqBidDto>();

    [JsonPropertyName("createdAt")]
    public DateTimeOffset CreatedAt { get; init; }

    [JsonPropertyName("acceptedBidId")]
    public string? AcceptedBidId { get; init; }
}
