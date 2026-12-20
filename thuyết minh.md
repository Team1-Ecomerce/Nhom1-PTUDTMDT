# THUYẾT MINH HỆ THỐNG E-PACK

## 1. Tổng quan bài toán và kiến trúc

E-PACK là sàn kết nối B2B giữa khách hàng doanh nghiệp/cá nhân có nhu cầu đặt sản xuất bao bì và các xưởng in/sản xuất. Khách hàng tìm mẫu, thiết kế hoặc mô tả quy cách, gửi yêu cầu báo giá và lựa chọn xưởng; xưởng giới thiệu năng lực, nhận RFQ, gửi báo giá và thực hiện đơn hàng. Hệ thống hỗ trợ các bước thanh toán, duyệt file in và theo dõi sản xuất.

Kiến trúc Backend chính thức được chọn duy nhất là Node.js/Express, không vận hành ASP.NET Core hay FastAPI song song:

```text
Khách hàng / Xưởng / Admin
          |
          v
Frontend HTML, CSS, JavaScript
          |
          v
Node.js + Express API (backend-node/)
          |
          +---- SQLite: Database/epack.db (16 bảng hiện hữu)
          |
          +---- Kho file: backend-node/uploads/
          |
          +---- MoMo/VNPay (khi cấu hình credentials)
          +---- Gemini API (key chỉ ở backend-node/.env)
```

Frontend hiện đã gọi API Node cho Auth, Pricing, Voucher, upload, chat, thiết kế/RFQ, đơn hàng, preflight, cập nhật tiến độ và thanh toán theo feature flags. Tuy nhiên, không phải toàn bộ màn hình và trải nghiệm đã bỏ dữ liệu Sandbox: trang chủ/danh mục, một số công cụ Dashboard/Admin và một số trường hồ sơ xưởng còn xử lý local. Cấu hình thật hiện hướng tới kiểm thử local; không đồng nghĩa đã triển khai production. Khi thiếu bộ key thanh toán, Backend cho phép sandbox simulation có đánh dấu trong response. Chưa xác nhận tích hợp thanh toán với giao dịch/tài khoản MoMo Business hoặc VNPay thật.

Frontend chịu trách nhiệm giao diện, preview và thu thập yêu cầu. Express xác thực JWT, kiểm tra vai trò/quyền sở hữu, xác thực lại dữ liệu và tính lại giá. SQLite là nguồn lưu trữ dữ liệu quan hệ; file nhị phân nằm trong thư mục uploads riêng và DB lưu URL/metadata cần thiết. Schema 16 bảng hiện có được giữ nguyên, không tạo bảng hoặc cột mới trong bước này.

## 2. Thuyết minh các luồng nghiệp vụ

### Luồng 1 — Guest, thiết kế 2D/3D và White-label

Người xem có thể khám phá sản phẩm, cấu hình quy cách và xem preview trước khi đăng nhập. Các thao tác gắn với danh tính như lưu thiết kế, tạo RFQ, tạo đơn hoặc thanh toán yêu cầu đăng nhập. Đăng ký/đăng nhập được xử lý tại `/api/auth/register` và `/api/auth/login`; mật khẩu được xác thực bằng bcrypt và phiên đăng nhập là JWT. Role nghiệp vụ được ánh xạ thành Customer, Supplier hoặc Admin. Tài khoản `inactive` và token của tài khoản đã bị vô hiệu hóa sẽ bị từ chối.

Trên trang chi tiết, khách cấu hình kích thước, vật liệu, gia công, số lượng, vị trí logo và lựa chọn giữ/bỏ nhãn E-PACK. Bỏ logo E-PACK thêm phụ phí White-label 200.000đ. `POST /api/pricing/calculate` truy vấn bậc giá từ DB và tự tính kết quả; Backend không tin đơn giá do trình duyệt gửi. Preview 2D/3D chỉ hỗ trợ hình dung, không phải chứng nhận file in.

Khi tải logo/artwork hoặc hồ sơ năng lực, Frontend gửi file tới `POST /api/uploads/design-asset`. API yêu cầu JWT, giới hạn loại file và dung lượng; portfolio PDF/DOCX dành cho Supplier và cập nhật `print_workshops.portfolio_file_url`. File được lưu ở `backend-node/uploads/`, trả URL server thay vì phụ thuộc ObjectURL/IndexedDB. Khi tạo thiết kế, cấu hình được lưu vào `saved_designs.config_json`, gồm vị trí logo và lựa chọn White-label; URL artwork bền vững gắn vào `artwork_file_url`.

### Luồng 2 — Ba cách đặt hàng và tìm xưởng phù hợp

Khách có thể bắt đầu theo ba hình thức:

1. **Mua mẫu có sẵn:** chọn biến thể từ catalog và số lượng; tạo đơn qua `POST /api/orders/from-catalog`. Server kiểm tra variant và MOQ, tính giá lại từ bảng `pricing_tiers`.
2. **Tùy chỉnh mẫu:** lưu cấu hình thiết kế, file và thông số; gửi RFQ theo cấu hình tùy chỉnh để xưởng xác nhận khả năng sản xuất và báo giá.
3. **Thiết kế mới từ đầu:** cung cấp quy cách, vật liệu, số lượng và yêu cầu; Backend lưu cấu hình thiết kế/RFQ để xưởng phản hồi.

`matchingService` lọc RFQ theo danh mục xưởng hỗ trợ, MOQ của biến thể và công suất tháng của xưởng. Quyền truy cập được suy ra từ JWT, không dùng `userId` hay `workshopId` do client tự khai. Schema hiện tại không có trường region hoặc MOQ riêng cho từng xưởng, vì vậy không thể thực hiện matching theo các thuộc tính đó nếu chưa có migration được duyệt. Thuật toán gợi ý không thay thế việc xưởng xác nhận năng lực thực tế.

### Luồng 3 — RFQ, báo giá, voucher và thanh toán

Customer tạo RFQ tại `POST /api/rfqs`; RFQ lưu trong `rfq_requests`. Supplier chỉ thấy RFQ phù hợp, gửi `unitPrice`, thời gian dự kiến và ghi chú tại `/api/rfqs/:id/quotes`; server tính tổng báo giá thay vì tin `totalPrice` của client và chặn xưởng gửi quote trùng cho cùng RFQ. Customer chỉ được chốt quote thuộc RFQ của mình. Việc chốt quote tạo `orders`/`order_items` trong SQLite transaction và cập nhật trạng thái RFQ.

Giá, số tiền giảm, phí giao hàng và tiền cọc được Backend tính lại khi tạo đơn. Voucher được kiểm tra theo trạng thái, thời hạn, tồn kho, giá trị đơn tối thiểu, số dòng sản phẩm, điều kiện khách hàng mới và giới hạn lượt dùng mỗi tài khoản. `POST /api/vouchers/validate` chỉ kiểm tra trước; khi thanh toán thành công, Backend kiểm tra lại rồi cập nhật tồn voucher và `voucher_usages` trong cùng transaction với việc settle payment.

Khi khách chọn cọc 50% hoặc thanh toán toàn bộ, `POST /api/payments/create` kiểm tra ownership và trạng thái đơn, tự tính amount từ DB và tạo transaction reference trong `payments`. Với credential được cấu hình, server tạo chữ ký HMAC-SHA256 cho MoMo hoặc HMAC-SHA512 cho VNPay; IPN/verify kiểm tra chữ ký bằng phép so sánh constant-time, reference, amount và trạng thái pending. Cập nhật payment/order và trừ voucher được thực hiện idempotent để callback gửi lặp không nhân đôi lượt dùng.

Khi không có đủ key của một gateway, Backend trả `isSandboxSimulated: true` và sử dụng luồng xác nhận mô phỏng có kiểm soát để phục vụ demo/test. Chữ ký mô phỏng không phải bằng chứng giao dịch gateway thật. Cấu hình MoMo/VNPay thật phải được đối chiếu với tài liệu và credential sandbox của nhà cung cấp; luồng IPN live chưa được xác thực bằng giao dịch thật. Một tình huống cần quy trình vận hành là voucher hết lượt trước khi callback thành công: transaction có thể rollback cập nhật nội bộ dù cổng thanh toán đã thu tiền. Triển khai thực tế cần cơ chế đối soát/refund hoặc xử lý ngoại lệ có kiểm soát.

### Luồng 4 — Duyệt file, sản xuất, giao hàng và Admin

Sau khi payment hợp lệ, đơn được đưa vào bước kiểm duyệt file. Do schema `orders.status` chỉ lưu các trạng thái lowercase hiện có và không có giá trị `FILE_REVIEW`, API biểu diễn trạng thái này trong DTO khi đơn đã xác nhận và payment đã settle (`orders.status = confirmed`, `payment_status = deposit_paid/paid`). Kết quả preflight được lưu trong `saved_designs.preflight_status`. Supplier của đơn hoặc Admin có thể gửi `PASSED`, `ERROR_RGB` hoặc `ERROR_BLEED` qua `PATCH /api/orders/:id/preflight`; chỉ `PASSED` mới chuyển đơn sang `in_production`, được biểu diễn cho Frontend là `IN_PRODUCTION`.

Supplier chỉ có thể cập nhật đơn thuộc xưởng của mình và phải đi đúng trình tự `IN_PRODUCTION` → `SHIPPING` → `COMPLETED`. Customer chỉ xem RFQ và order thuộc user ID trong JWT; Supplier chỉ xem RFQ phù hợp và đơn thuộc workshop; Admin mới được liệt kê toàn bộ đơn kèm summary. Không dựa vào ID hoặc trạng thái do giao diện tự truyền để cấp quyền.

Admin có thể xem user, đặt lại mật khẩu về `123456` đã băm bcrypt và vô hiệu hóa thành viên bằng `status = 'inactive'`. Đây là soft-delete: user ID, khóa ngoại và lịch sử RFQ/order được giữ nguyên. Một số KPI/chức năng quản lý của trang Admin và chỉnh sửa hồ sơ xưởng chưa có API riêng nên giao diện còn một phần Sandbox/local.

### Luồng 5 — Trợ lý AI Hybrid ba tầng

1. **FAQ tầng 1:** câu hỏi phổ biến được trả lời tại Frontend để giảm độ trễ và chi phí.
2. **AI tầng 2:** câu hỏi cần tư vấn được gửi tới `POST /api/chat`; Express đọc `GEMINI_API_KEY` từ `.env`, áp dụng phạm vi tư vấn E-PACK rồi gọi Gemini. Key không được gửi xuống browser.
3. **Fallback tầng 3:** khi thiếu key, lỗi/quota hoặc nhà cung cấp không khả dụng, server trả nội dung fallback an toàn theo contract `{ reply, actions: [] }`.

Không gửi credential, dữ liệu thanh toán nhạy cảm hoặc thông tin cá nhân không cần thiết sang nhà cung cấp AI. Khi triển khai thật cần giới hạn tốc độ, kích thước prompt, thời gian chờ, chi phí và nội dung log.

## 3. Lưu ý kỹ thuật: validation, đồng thời và an toàn

### Kiểm tra đầu vào (Validation)

Không tin dữ liệu gửi từ trình duyệt, kể cả khi UI đã validation. Backend phải kiểm tra schema, kiểu, giới hạn và quyền cho mọi request: số lượng là số nguyên dương và đạt MOQ; kích thước/vật liệu/variant hợp lệ; file đúng loại và giới hạn; giá, discount, shipping, deposit và amount được tính lại từ DB; voucher còn hạn/tồn và chưa vượt giới hạn user; RFQ/order/workshop thuộc đúng người gọi. Các trạng thái phải chuyển theo lifecycle và chỉ role phù hợp mới được thao tác. Không phản hồi thành công khi validation hoặc xử lý thất bại.

### Xử lý đồng thời (Concurrency)

Nếu chỉ còn một lượt voucher nhưng hai khách cùng dùng gần như đồng thời, việc đọc rồi trừ tồn bằng hai thao tác riêng có thể cho cả hai cùng thành công. Vì vậy, khi settle payment, Backend chạy trong SQLite transaction: đọc lại payment/order/voucher, kiểm tra điều kiện, ghi usage và trừ tồn đúng một lần cùng cập nhật trạng thái. Callback lặp được xử lý idempotent; nếu không còn tồn hoặc trạng thái đã thay đổi, transaction không được để dữ liệu dở dang hay số tồn âm. Tạo order từ quote/catalog và tạo payment pending cũng dùng transaction để các bản ghi liên quan được ghi nhất quán.

### Giới hạn schema và mức độ sẵn sàng

DB giữ 16 bảng hiện hữu và bật `PRAGMA foreign_keys = ON`; các tên cột được ánh xạ thành DTO `camelCase`. Không thêm cột/bảng trong bước này: `FILE_REVIEW` là trạng thái DTO, còn DB lưu `confirmed`; preflight lưu tại `saved_designs`. DB không có region hoặc MOQ riêng của xưởng. Các integration test chạy trên bản sao tạm của `Database/epack.db`; không dùng file DB thật làm fixture ghi.

