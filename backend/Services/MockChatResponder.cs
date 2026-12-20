using EPack.Api.Contracts;
using EPack.Api.Controllers;

namespace EPack.Api.Services;

public sealed class MockChatResponder : IChatResponder
{
    public Task<ChatResponse> GetReplyAsync(ChatRequest request, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();

        return Task.FromResult(new ChatResponse
        {
            Reply = "E-PACK hỗ trợ Hộp giấy, Túi giấy, Tube giấy và Nhãn in. Hãy cấu hình chất liệu, kích thước và số lượng, sau đó bấm “Yêu cầu báo giá” để nhận giá chính xác từ xưởng.",
            Actions =
            [
                new ChatAction
                {
                    Label = "🎨 Thiết kế từ đầu",
                    Href = "product-detail.html?id=box-1&studio=1"
                },
                new ChatAction
                {
                    Label = "📋 Xem mẫu nổi bật",
                    Href = "category.html"
                }
            ]
        });
    }
}
