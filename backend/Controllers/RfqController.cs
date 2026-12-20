using EPack.Api.Contracts;
using Microsoft.AspNetCore.Mvc;

namespace EPack.Api.Controllers;

[ApiController]
[Route("api/rfqs")]
public sealed class RfqController : ControllerBase
{
    private const decimal LogoRemovalFeeVnd = 500000m;
    private static readonly object RfqLock = new();
    private static readonly List<RfqDto> Rfqs =
    [
        new RfqDto
        {
            Id = "API-RFQ-260601",
            BuyerName = "Cà Phê Mộc",
            ProductId = "bag-3",
            ProductName = "Túi giấy Đáy dẹp",
            Dimensions = new RfqDimensionsDto { Length = 180, Width = 80, Height = 240 },
            Material = "Kraft",
            Finish = "Cán mờ",
            Quantity = 3000,
            NeededBy = "2027-01-15",
            Notes = "RFQ seed từ ASP.NET Mock API.",
            Status = "Pending",
            CreatedAt = DateTimeOffset.UtcNow
        }
    ];

    [HttpGet]
    [ProducesResponseType(typeof(IReadOnlyList<RfqDto>), StatusCodes.Status200OK)]
    public ActionResult<IReadOnlyList<RfqDto>> GetRfqs()
    {
        lock (RfqLock)
        {
            return Ok(Rfqs.ToArray());
        }
    }

    [HttpPost]
    [ProducesResponseType(typeof(RfqDto), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ValidationProblemDetails), StatusCodes.Status400BadRequest)]
    public ActionResult<RfqDto> CreateRfq([FromBody] CreateRfqRequest request)
    {
        var id = Guid.NewGuid().ToString("N")[..12].ToUpperInvariant();
        var rfq = new RfqDto
        {
            Id = $"RFQ-{id}",
            BuyerName = request.BuyerName.Trim(),
            ProductId = request.ProductId.Trim(),
            ProductName = request.ProductName.Trim(),
            Dimensions = request.Dimensions,
            Material = request.Material.Trim(),
            Finish = request.Finish.Trim(),
            Quantity = request.Quantity,
            RemoveEpackLogo = request.RemoveEpackLogo,
            LogoRemovalFee = request.RemoveEpackLogo ? LogoRemovalFeeVnd : 0,
            NeededBy = request.NeededBy.Trim(),
            Notes = request.Notes.Trim(),
            Status = "Pending",
            Bids = Array.Empty<RfqBidDto>(),
            CreatedAt = DateTimeOffset.UtcNow
        };

        lock (RfqLock)
        {
            Rfqs.Insert(0, rfq);
        }

        return Created("/api/rfqs", rfq);
    }
}
