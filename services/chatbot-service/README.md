# AI Chatbot Service (FR-BOT-01–04)

Trợ lý hỗ trợ khách hàng của VMarket: hỏi đáp RAG trên kho tri thức (FAQ/chính sách + catalog),
tra cứu đơn hàng của chính người hỏi, chuyển tiếp hỗ trợ và lịch sử hội thoại.

- FastAPI, cổng **8102**, route qua gateway: `/api/ai/chat/**`
- MongoDB `vmarket_chatbot`: `conversations`, `messages`, `knowledge_chunks` (kèm vector), `support_tickets`
- Hợp đồng API: [docs/openapi/chatbot-service.yaml](../../docs/openapi/chatbot-service.yaml)

## Chạy bằng Docker Compose

```bash
docker compose up -d --build chatbot-service    # từ gốc repo; kéo theo mongo + mongo-init-replica
curl http://localhost:8102/api/ai/chat/health   # hoặc qua gateway: http://localhost:8080/api/ai/chat/health
```

Container đọc cấu hình LLM/embedding từ `services/chatbot-service/.env` nếu file tồn tại; các biến kết nối
(MongoDB, JWT secret, URL service) do `docker-compose.yml` đặt và luôn ghi đè file đó. order-service và
product-service chạy trong cùng network nên chatbot gọi chúng qua tên service.

## Chạy local

```bash
docker compose up -d mongo                 # từ gốc repo (Mongo publish ra host ở 27018)
cd services/chatbot-service
python -m venv .venv && .venv\Scripts\activate    # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
copy .env.example .env                     # macOS/Linux: cp
uvicorn main:app --port 8102
```

Lần khởi động đầu, nếu kho tri thức trống, service tự nạp `knowledge/*.md`. Thử nhanh:

```bash
curl -X POST http://localhost:8102/api/ai/chat/messages -H "Content-Type: application/json" \
  -d "{\"message\": \"Chính sách đổi trả như thế nào?\"}"
```

Test: `python -m unittest discover -s tests/unit -v` (không cần hạ tầng) và
`python -m unittest discover -s tests/integration -v` (cần MongoDB; đặt `MONGO_HOST`/`MONGO_PORT` nếu khác mặc định).

Docker (context là chính thư mục service): `docker build -t vmarket-chatbot services/chatbot-service`.

## Một lượt chat được xử lý thế nào

Ý định được quyết định bằng luật cố định, theo thứ tự:

1. **Yêu cầu gặp người hỗ trợ** (FR-BOT-03) → người đã đăng nhập được tạo phiếu hỗ trợ; khách được hướng dẫn liên hệ.
   Hỏi lại trong cùng hội thoại khi phiếu còn `OPEN` thì nhận lại mã phiếu đó, không tạo phiếu mới. Việc
   này là một upsert nguyên tử kèm unique index một phiếu `OPEN` cho mỗi hội thoại, nên request đồng thời
   (bấm đúp, nhiều tab) cũng chỉ ra một phiếu. Phiếu `OPEN` trùng có từ trước khi có index được đánh dấu
   `DUPLICATE` lúc khởi động.
2. **Hủy đơn** ("hủy đơn #XXXXXXXX") → kiểm tra đơn rồi trả nút `cancel_order` (`confirm: true`). Trợ lý
   **không tự hủy**: client hỏi lại người dùng rồi gọi `PUT /api/orders/{id}/cancel` bằng token của họ. Đơn
   đã qua "Chờ xác nhận" được giải thích lý do; không kèm mã thì liệt kê các đơn còn hủy được.
   "Làm sao để hủy đơn" vẫn là câu hỏi chính sách (RAG).
3. **Hỏi đơn hàng** (FR-BOT-02) → gọi order-service; khách được yêu cầu đăng nhập. Nhận mã đầy đủ,
   mã ngắn `#XXXXXXXX` như app hiển thị, hoặc đơn vừa nhắc trong hội thoại ("đơn thứ 2", "đơn kia").
   Một đơn cụ thể có thêm: tên sản phẩm (product-service), bước giao hàng, shipper, lý do giao thất bại
   và giờ giao lại (delivery-service), trạng thái thanh toán và hoàn tiền (payment-service). Các service
   này được gọi bằng **token của người hỏi**; lỗi ở phần bổ sung chỉ làm câu trả lời ngắn lại.
   Hoàn tiền được tính theo số tiền của từng khoản: "đang hoàn", "đã hoàn X, còn Y đang chờ hoàn", "đã
   hoàn một phần X trên Z" (trả hàng một phần) và chỉ nói "đã hoàn toàn bộ" khi không còn khoản nào chờ và
   tổng đã hoàn bằng số tiền đã thanh toán.
4. **Sản phẩm** → câu hỏi tiếp về sản phẩm vừa hiện ("sản phẩm 1 còn size L không", "cái thứ hai giá
   bao nhiêu"), hoặc tìm mới trực tiếp từ `GET /api/products` ("tìm áo polo dưới 300k", "từ 100k đến 1
   triệu", "rẻ nhất", "bán chạy"). Giá và tồn kho luôn mới. product-service lỗi → chuyển sang RAG.
5. **Chào hỏi / cảm ơn** → câu chào cố định.
6. **Còn lại là RAG** (FR-BOT-01): tìm các đoạn tri thức gần nhất theo cosine.
   - Không đoạn nào đạt `RETRIEVAL_MIN_SCORE` → **từ chối lịch sự**, không gọi LLM; câu hỏi được đếm
     (không kèm người hỏi) để admin bổ sung tri thức.
   - Có LLM → LLM chỉ được trả lời dựa trên các đoạn đó; nếu nó thấy ngữ cảnh không đủ thì trả `NO_ANSWER` và người dùng nhận câu từ chối.
   - Không cấu hình LLM → chế độ **trích dẫn**: trả nguyên văn đoạn khớp nhất.

Mọi câu trả lời RAG kèm `sources` (đoạn tri thức đã dùng). LLM lỗi hoặc quá hạn → `503 CHAT_UNAVAILABLE` ("thử lại sau").

Mỗi câu trả lời còn có:

- `actions`: nút cho client (xem đơn, theo dõi giao hàng, thanh toán, hủy đơn, xem / thêm sản phẩm vào
  giỏ, phiếu hỗ trợ, đăng nhập).
- `products`: thẻ sản phẩm.
- `suggestions`: câu hỏi gợi ý tiếp theo.

Cả ba được lưu cùng lịch sử. Đơn và sản phẩm vừa hiện được lưu vào `context` của hội thoại (chỉ người đã
đăng nhập) để hiểu câu hỏi tiếp theo; dữ liệu này không bao giờ gửi cho nhà cung cấp LLM.

## Phiếu hỗ trợ và đánh giá

- Phiếu đi `OPEN` → `ANSWERED` (admin trả lời: `POST /tickets/{id}/replies`, `close: true` để đóng luôn)
  → `CLOSED`. Người mua đóng phiếu của mình bằng `POST /tickets/{id}/close`. Nếu sau khi admin trả lời người
  mua vẫn yêu cầu hỗ trợ trong cùng hội thoại, tin nhắn của họ được thêm vào phiếu (`by: BUYER`) và phiếu
  quay lại `OPEN`, không tạo phiếu mới. Phiếu đã đóng là cuối cùng; hỏi lại sẽ mở phiếu mới.
- Mỗi trả lời, và việc admin đóng phiếu, phát `SupportTicketReplied` lên Event Bus (`CHAT_EVENTS_ENABLED=true`,
  bắt buộc `RABBITMQ_USERNAME` / `RABBITMQ_PASSWORD`). notification-service báo người mua (in-app, push, email)
  theo nhóm "Hỗ trợ khách hàng". Người mua tự đóng phiếu thì không báo.
- Outbox nằm ngay trong phiếu: cùng lệnh cập nhật ghi trả lời/đóng phiếu thêm một mục `notifications`,
  nên không có lúc phiếu đã đổi mà thông báo chưa được ghi nhận. Service gửi ngay với publisher confirm
  và chỉ xóa mục khi RabbitMQ xác nhận. Gửi lỗi thì giữ lại và một vòng nền thử lại sau 30 s, 60 s,
  120 s... (tối đa 1 giờ; chu kỳ `CHAT_EVENT_RETRY_SECONDS`). `eventId` giữ nguyên qua mọi lần thử, và
  notification-service khử trùng theo `eventId`, nên gửi lại không tạo thông báo thứ hai.
- Response trả lời/đóng phiếu của admin có `notification`: `SENT` (broker đã xác nhận), `QUEUED` (đã lưu,
  sẽ gửi lại), `DISABLED` (`CHAT_EVENTS_ENABLED=false`, người mua chỉ thấy trong mục Phiếu hỗ trợ), `NONE`
  (admin đóng phiếu của chính mình). Trang admin hiện đúng trạng thái này, không mặc định là đã báo.
- 👍/👎: `POST /messages/{id}/feedback` (chỉ chủ hội thoại). Admin xem `GET /admin/insights`: tổng đánh
  giá, câu hỏi bị từ chối nhiều nhất, câu trả lời bị chấm 👎 kèm góp ý. Trang web admin "Hỗ trợ & Trợ lý AI".
  Lượt tra cứu đơn, hủy đơn và chuyển hỗ trợ bị chấm 👎 chỉ được đếm (`feedback.downPersonal`), không
  hiện nội dung, vì câu trả lời chứa dữ liệu đơn của một người (mã đơn, shipper, số tiền). Câu hỏi, câu
  trả lời và góp ý còn lại được che lúc đọc, nên dữ liệu lưu trước khi có bước che cũng không lộ.

## Danh tính và dữ liệu riêng tư

- Danh tính **chỉ** lấy từ access token đã verify (HS256, `AUTH_JWT_SECRET`, issuer `auth-service`) — không đọc
  `userId` từ body (field lạ bị từ chối 400) và không tin header `X-User-*`.
- `POST /messages` và `/health` là public ở gateway để khách hỏi đáp chung, nên gateway không verify token ở
  route này; service tự verify. Token sai/hết hạn → 401, **không** hạ xuống thành khách.
- Tra cứu đơn: service chuyển tiếp nguyên token của người hỏi tới `GET /api/orders[/{id}]`. Order-service tự
  suy ra chủ đơn từ token, nên mã đơn của người khác trả 404 y như mã không tồn tại. Chatbot không có cách nào
  chỉ định người dùng khác.
- Câu trả lời đơn hàng chỉ gồm mã, trạng thái, thời điểm đặt, số sản phẩm, tổng tiền — không lặp lại địa chỉ/số
  điện thoại. Dữ liệu đơn hàng **không bao giờ** được gửi tới nhà cung cấp LLM, kể cả qua lịch sử hội thoại.
- Lịch sử và phiếu hỗ trợ luôn được lọc theo `userId` của chủ sở hữu ngay ở tầng truy vấn MongoDB; id hội thoại
  của người khác trả 404. Vai trò `ADMIN` xem được mọi phiếu hỗ trợ và đọc được (chỉ đọc) tin nhắn của hội
  thoại đã phát sinh phiếu; hội thoại không có phiếu vẫn trả 404 với `ADMIN`.
- Log không ghi nội dung chat, token hay URL.

## Lịch sử hội thoại

`GET /conversations/{id}/messages` trả trang mới nhất trước (`limit` mặc định 100, tối đa 200), trong trang
xếp cũ → mới. `hasMore: true` thì gửi `nextCursor` vào `?before=` để đọc tiếp về trước. Thứ tự ổn định theo
`(createdAt, turnId, position)` nên các lượt cùng mili giây không bị lặp hay mất giữa hai trang.

## Kho tri thức

```bash
python manage.py ingest             # FAQ/chính sách trong knowledge/*.md
python manage.py ingest --catalog   # thêm sản phẩm đang hiển thị từ product-service
```

- Mỗi mục `##` trong `knowledge/*.md` là một đoạn tri thức; tiêu đề mục được tính trọng số cao khi tìm, nên hãy
  viết tiêu đề bằng đúng từ người mua hay dùng. Nội dung hiện tại biên soạn từ `docs/SRS-VMarket.md`.
- `--catalog` đọc API export nội bộ của product-service (`X-Internal-Api-Key`, cần `INTERNAL_API_KEY`), mỗi sản
  phẩm đang hiển thị thành một đoạn (tên, giá, tình trạng hàng, đánh giá, mô tả).
- Nạp lại là idempotent: chỉ đoạn đổi nội dung mới được embed lại, đoạn không còn ở nguồn bị xóa. Service đang
  chạy tự đọc lại kho sau tối đa `KNOWLEDGE_REFRESH_SECONDS`.

### Embedding

| `EMBEDDING_PROVIDER` | Cách hoạt động | Khi nào dùng |
| --- | --- | --- |
| `hashing` (mặc định) | Vector 1024 chiều băm từ từ đơn và cặp từ liền kề, không dấu. Chạy offline, không cần model. | Dev, demo, CI |
| `openai_compatible` | Gọi `LLM_BASE_URL/embeddings` với `EMBEDDING_MODEL` (OpenAI-compatible, kể cả Ollama). | Khi cần hiểu ngữ nghĩa |

`hashing` là so khớp **từ vựng**, không phải ngữ nghĩa: câu hỏi diễn đạt bằng từ khác hẳn kho tri thức sẽ bị từ
chối thay vì được trả lời. Đổi provider/model phải chạy lại `manage.py ingest` (vector cũ bị bỏ qua) và hiệu
chỉnh lại `RETRIEVAL_MIN_SCORE` — ngưỡng 0.25 chỉ đúng cho `hashing`. Bộ câu hỏi trong/ngoài phạm vi dùng để
hiệu chỉnh nằm ở `tests/unit/test_chatbot.py`.

### LLM

Bất kỳ endpoint OpenAI-compatible `/chat/completions`. Đặt `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` và
`ALLOW_EXTERNAL_QUERY_TEXT=true` (xác nhận cho phép gửi câu hỏi + đoạn tri thức ra nhà cung cấp ngoài). Với
`LLM_PROVIDER=ollama` thì không cần key và được dùng `http://`.

## Giới hạn hiện tại

- Tìm sản phẩm trong chat luôn đọc trực tiếp product-service. Riêng các đoạn catalog trong kho RAG
  (`ingest --catalog`) vẫn là bản của lần nạp gần nhất.
- Tìm vector là quét toàn bộ trong bộ nhớ — phù hợp FAQ + vài nghìn sản phẩm; lớn hơn cần chỉ mục ANN.
- Nhận diện ý định (đơn, hủy đơn, tìm sản phẩm, câu hỏi tiếp) bằng luật từ khóa tiếng Việt; câu diễn đạt
  lạ có thể rơi vào RAG. Ngữ cảnh hội thoại chỉ có với người đã đăng nhập (khách không có hội thoại).
- Khoảng giá không ghi đơn vị được hiểu là nghìn đồng ("dưới 300" = 300.000 ₫).
- Câu hỏi bị từ chối và góp ý 👎 được lưu không kèm người hỏi, sau khi che số điện thoại, email, mã đơn,
  dãy số dài và số nhà (`privacy.py`). Che theo mẫu nên không bắt được mọi dữ liệu cá nhân (ví dụ tên
  người). Câu hỏi bị từ chối tự xóa sau `CHAT_UNANSWERED_RETENTION_DAYS` ngày (mặc định 90, TTL index).
- Giới hạn tần suất dùng rate limit theo IP của gateway.
