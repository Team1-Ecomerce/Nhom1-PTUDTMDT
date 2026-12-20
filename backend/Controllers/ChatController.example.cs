using EPack.Api.Contracts;
using Microsoft.AspNetCore.Mvc;

namespace EPack.Api.Controllers;

public interface IChatResponder
{
    Task<ChatResponse> GetReplyAsync(ChatRequest request, CancellationToken cancellationToken);
}

[ApiController]
[Route("api/chat")]
public sealed class ChatController : ControllerBase
{
    [HttpPost]
    [ProducesResponseType(typeof(ChatResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<ChatResponse>> Post(
        [FromBody] ChatRequest request,
        [FromServices] IChatResponder responder,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Message))
        {
            return BadRequest(new ProblemDetails { Title = "Message is required." });
        }

        var response = await responder.GetReplyAsync(request, cancellationToken);
        return Ok(response);
    }
}
