# Trợ lý AI cục bộ với Ollama và Qwen

Backend dùng Ollama mặc định. Qwen chỉ phân tích nội dung thành một kế hoạch có cấu trúc; backend kiểm tra dữ liệu, yêu cầu xác nhận và gọi service để lưu. Model không nhận `userId`, `foodId`, quyền hay kết quả thực thi.

## Cấu hình

Các biến đã được thêm vào `.env` cục bộ; không commit secret.

```env
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3:4b-instruct
AI_TIMEOUT_MS=60000
AUTH_EXCHANGE_SECRET=<chuỗi ngẫu nhiên ít nhất 32 ký tự, giống bên frontend>
```

`AUTH_EXCHANGE_SECRET` cũng phải có trong `nutriwise-fe/.env.local`. Nó chỉ xác thực trao đổi danh tính từ callback NextAuth sang backend; không đưa biến này vào `NEXT_PUBLIC_*`.

## Cài và chạy model

Trên Windows, cài Ollama từ trang chính thức rồi mở PowerShell mới:

```powershell
ollama pull qwen3:4b-instruct
ollama run qwen3:4b-instruct
```

Server Ollama phục vụ local tại `http://127.0.0.1:11434`. Qwen3 4B bản Q4_K_M có dung lượng khoảng 2.5 GB; phù hợp để bắt đầu trên máy 16 GB RAM. Nếu máy phản hồi chậm, đóng các ứng dụng nặng trước hoặc đổi `OLLAMA_MODEL` sang `qwen3:1.7b` để thử chức năng.

Khởi động backend, rồi gọi `GET /ai-assistant/assistant-status`. Trạng thái chỉ báo sẵn sàng khi Ollama truy cập được và model cấu hình đã được tải; model lỗi sẽ trả lỗi rõ ràng, không báo đã ghi dữ liệu.

## Luồng ghi dữ liệu

1. Người dùng yêu cầu, ví dụ: “Ghi 250 ml nước”.
2. Model trả kế hoạch JSON; backend xác thực amount, thời gian và tài khoản.
3. Ứng dụng hiển thị “Ghi 250 ml nước … Bạn xác nhận lưu không?”.
4. Người dùng xác nhận. Backend lưu nước/bữa ăn, lịch sử chat và receipt chống trùng trong cùng transaction.
5. Nếu mạng lỗi, client gửi lại cùng `requestId`; backend trả receipt cũ thay vì ghi lần hai.

Với bữa ăn, backend chỉ khớp chính xác một thực phẩm đang hoạt động và kiểm tra đơn vị/khẩu phần trước khi yêu cầu xác nhận. Khi không khớp, trợ lý hỏi lại thay vì tự đoán.
