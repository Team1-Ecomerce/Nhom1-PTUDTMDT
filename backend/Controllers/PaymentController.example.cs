using EPack.Api.Contracts;
using Microsoft.AspNetCore.Mvc;

namespace EPack.Api.Controllers;

[ApiController]
[Route("api/payments")]
public sealed class PaymentController : ControllerBase
{
    private readonly IConfiguration _configuration;

    public PaymentController(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    [HttpPost("create")]
    [ProducesResponseType(typeof(PaymentCreateResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status501NotImplemented)]
    public ActionResult<PaymentCreateResponse> Create([FromBody] PaymentCreateRequest request)
    {
        if (request.Provider == "MOMO")
        {
            var partnerCode = _configuration["MoMo:PartnerCode"];
            var accessKey = _configuration["MoMo:AccessKey"];
            var secretKey = _configuration["MoMo:SecretKey"];
            if (string.IsNullOrWhiteSpace(partnerCode)
                || string.IsNullOrWhiteSpace(accessKey)
                || string.IsNullOrWhiteSpace(secretKey))
            {
                return Problem(
                    statusCode: StatusCodes.Status503ServiceUnavailable,
                    title: "MoMo gateway is not configured.");
            }
        }
        else if (request.Provider == "VNPAY")
        {
            var tmnCode = _configuration["VNPay:TmnCode"];
            var hashSecret = _configuration["VNPay:HashSecret"];
            if (string.IsNullOrWhiteSpace(tmnCode) || string.IsNullOrWhiteSpace(hashSecret))
            {
                return Problem(
                    statusCode: StatusCodes.Status503ServiceUnavailable,
                    title: "VNPay gateway is not configured.");
            }
        }
        else
        {
            return BadRequest(new ProblemDetails { Title = "Unsupported payment provider." });
        }

        // Recalculate the order amount and persist the payment before creating a signed gateway URL.
        return Problem(
            statusCode: StatusCodes.Status501NotImplemented,
            title: "Gateway request signing and payment persistence are not implemented.");
    }

    [HttpPost("verify")]
    [ProducesResponseType(typeof(PaymentVerificationResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status501NotImplemented)]
    public ActionResult<PaymentVerificationResponse> Verify([FromBody] PaymentCallbackRequest request)
    {
        if (request.Provider == "MOMO")
        {
            var secretKey = _configuration["MoMo:SecretKey"];
            if (string.IsNullOrWhiteSpace(secretKey))
            {
                return Problem(
                    statusCode: StatusCodes.Status503ServiceUnavailable,
                    title: "MoMo callback verification is not configured.");
            }
        }
        else if (request.Provider == "VNPAY")
        {
            var hashSecret = _configuration["VNPay:HashSecret"];
            if (string.IsNullOrWhiteSpace(hashSecret))
            {
                return Problem(
                    statusCode: StatusCodes.Status503ServiceUnavailable,
                    title: "VNPay callback verification is not configured.");
            }
        }
        else
        {
            return BadRequest(new ProblemDetails { Title = "Unsupported payment provider." });
        }

        // Implement server-side HMAC-SHA256 (MoMo) or HMAC-SHA512 (VNPay) verification before accepting a callback.
        return Problem(
            statusCode: StatusCodes.Status501NotImplemented,
            title: "Gateway signature verification is not implemented.");
    }
}
