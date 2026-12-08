# Event Bus (RabbitMQ) — Quy ước dùng chung

> Ticket: **PBL6-39**. Tài liệu này là "nguồn sự thật" cho cách các service giao tiếp
> bất đồng bộ qua RabbitMQ. Mọi service (Java/Spring Boot và Python/FastAPI) PHẢI
> tuân theo quy ước này khi publish / subscribe sự kiện.

## 1. Nguyên tắc

Theo kiến trúc đã thống nhất ở PBL6-4 (database-per-service):

- Mỗi service sở hữu CSDL riêng, **KHÔNG truy cập trực tiếp CSDL của service khác**.
- Đồng bộ dữ liệu giữa các service chỉ qua **API (đồng bộ)** hoặc **sự kiện (bất đồng bộ)**.
- Một sự kiện có thể có nhiều service nhận (publish/subscribe), service phát không
  biết và không phụ thuộc ai đang nghe.

Ví dụ: Product Catalog **phát** `ProductCreated`; AI Search **nhận** để đồng bộ chỉ
mục Elasticsearch (FR-SRCH-04), Recommendation nhận để cập nhật đặc trưng gợi ý.

## 2. Topology (exchange / queue / routing key)

| Thành phần | Quy ước | Ví dụ |
|---|---|---|
| Exchange | **1 topic exchange** chung cho cả hệ: `vmarket.events` (durable) | `vmarket.events` |
| Routing key | `=` **tên sự kiện** (PascalCase, khớp SRS §8.1) | `ProductCreated` |
| Queue | `{tên-service}.events.v{n}` (durable, do chính service nhận khai báo) | `product.events.v2` |
| Binding | Queue bind tới exchange theo từng routing key mà service nhận | `ai-search.events.v2` ← `ProductCreated` |
| Dead-letter | `{exchange}.dlx` và `{queue}.dead` | `vmarket.events.dlx`, `product.events.v2.dead` |

- Exchange, queue, binding **durable** (không tự xoá) để không mất sự kiện.
- Service phát sự kiện **không tự khai báo queue** (không cần biết ai nghe).
- Service nhận tự khai báo queue + binding cho các sự kiện nó quan tâm.
- Khi bổ sung hoặc thay đổi queue arguments (ví dụ DLX), phải tăng hậu tố phiên
  bản queue. Không redeclare một durable queue cũ với arguments khác vì RabbitMQ
  sẽ trả `PRECONDITION_FAILED`. Queue cũ chỉ được xóa sau khi đã drain và rollout
  consumer phiên bản mới hoàn tất.

### Chuyển queue Product từ `product.events` sang `product.events.v2`

Khi nâng cấp một broker đang có queue `product.events`, tạm dừng publisher,
khởi động Product Service để khai báo `product.events.v2`, rồi chuyển các message
đang chờ từ queue cũ sang queue mới bằng RabbitMQ Shovel với acknowledgement
`on-confirm` (đích là default exchange, routing key `product.events.v2`).
Kiểm tra `messages_ready` và `messages_unacknowledged` của queue cũ đều bằng 0
trước khi xóa queue cũ và bật lại publisher. Giữ nguyên `eventId` khi chuyển;
consumer xử lý các event trùng theo khóa nghiệp vụ. Không xóa queue cũ khi còn
message hoặc khi Shovel chưa xác nhận đích đã nhận.

AI Search áp dụng cùng quy trình khi chuyển `ai-search.events` sang
`ai-search.events.v2`: khai báo queue v2 cùng DLX, Shovel toàn bộ message từ queue
cũ với acknowledgement `on-confirm`, kiểm tra queue cũ đã drain, rồi mới xóa.

## 3. Lược đồ thông điệp (message schema)

Mọi thông điệp đều là JSON theo **envelope** chuẩn:

```json
{
  "eventId": "3f2c...uuid",
  "eventType": "ProductCreated",
  "timestamp": 1730000000000,
  "payload": { }
}
```

- `eventId` — định danh duy nhất (UUID), dùng để tracing / idempotency.
- `eventType` — tên sự kiện (khớp `§2` routing key).
- `timestamp` — epoch **millis** (UTC) lúc phát sự kiện.
- `payload` — dữ liệu nghiệp vụ riêng của từng sự kiện (định nghĩa ở `§5`).

## 4. Cách dùng

### 4.1. Service Java (Spring Boot) — qua thư viện `shared-events`

Thêm dependency:

```xml
<dependency>
  <groupId>com.vmarket</groupId>
  <artifactId>shared-events</artifactId>
  <version>0.0.1-SNAPSHOT</version>
</dependency>
```

**Publish** (tự động cấu hình, không cần cấu hình thêm):

```java
@Service
public class ProductEventPublisher {
    private final EventPublisher eventPublisher; // inject từ shared-events

    public void publishCreated(ProductCreated payload) {
        eventPublisher.publish(EventType.PRODUCT_CREATED, payload);
    }
}
```

**Subscribe** — chỉ cần implement `EventConsumer<T>` (khai báo là Spring bean) và bật
`listen`:

```java
@Component
public class ProductIndexConsumer implements EventConsumer<ProductCreated> {
    public String eventType() { return EventType.PRODUCT_CREATED; }
    public Class<ProductCreated> payloadType() { return ProductCreated.class; }
    public void handle(ProductCreated payload, EventEnvelope envelope) {
        // đồng bộ chỉ mục...
    }
}
```

```yaml
app:
  events:
    listen: true
    queue: notification.events.v1         # {tên-service}.events.v{n}
    bindings:                             # routing key cần nhận
      - ProductCreated
      - OrderPlaced
```

### 4.2. Service Python (FastAPI) — qua `pika`

Không dùng được thư viện Java; Python tự khai báo theo ĐÚNG quy ước ở `§2`/`§3`
(xem mẫu `services/ai-search-service/event_consumer.py` và
`services/recommendation-service/event_consumer.py`). Queue PHẢI khai báo kèm
arguments DLX, và DLQ phải được khai báo + bind — nếu không message lỗi consumer
sẽ bị mất thay vì rơi vào `{queue}.dead`:

```python
channel.exchange_declare(exchange="vmarket.events", exchange_type="topic", durable=True)
channel.exchange_declare(exchange="vmarket.events.dlx", exchange_type="topic", durable=True)
channel.queue_declare(queue="ai-search.events.v2", durable=True, arguments={
    "x-dead-letter-exchange": "vmarket.events.dlx",
    "x-dead-letter-routing-key": "ai-search.events.v2.dead",
})
channel.queue_declare(queue="ai-search.events.v2.dead", durable=True)
channel.queue_bind(queue="ai-search.events.v2.dead", exchange="vmarket.events.dlx",
                   routing_key="ai-search.events.v2.dead")
channel.queue_bind(queue="ai-search.events.v2", exchange="vmarket.events", routing_key="ProductCreated")
```

CẢNH BÁO (bài học PBL6-15 Review 3): consumer catalog (AI Search,
Recommendation) phải khai báo queue/binding SỚM — kể cả khi logic nghiệp vụ
chưa có (skeleton chỉ log). Nếu không, `ProductCreated`/`ProductUpdated`/
`ProductDeleted` phát ra sẽ không có queue nào nhận (`NO_ROUTE`) và event bị
park phía outbox của Product Catalog (xem `§7`).

## 5. Danh mục sự kiện

Đầy đủ xem **SRS §8.1 Phụ lục A**. Dưới đây là một số sự kiện chính (hằng số trong
`com.vmarket.events.EventType`):

| Sự kiện | Phát | Nhận |
|---|---|---|
| `ProductCreated` / `ProductUpdated` / `ProductDeleted` | Product Catalog | AI Search, Recommendation |
| `ShopApproved` / `ShopSuspended` | Shop | Auth (PBL6-27), Product Catalog, Notification |
| `OrderPlaced` | Order | Product Catalog, Payment, Notification, Recommendation |
| `OrderStatusChanged` | Order | Product Catalog, Notification, Recommendation |
| `CartItemsPurchased` | Order | Cart |
| `StockReserved` / `StockReleased` / `StockReservationFailed` | Product Catalog | Order |
| `ProductModerated` | Product Catalog | Notification |
| `ProductModerationRequested` | Product Catalog | Notification/Admin workflow |
| `PaymentSucceeded` / `PaymentFailed` | Payment | Order, Notification |
| `PaymentRefunded` (`orderId`, `amount`, `reason`, `fullyRefunded`) | Payment, mỗi khoản hoàn được xác nhận | Order (chỉ chốt `REFUNDED` khi `fullyRefunded=true`), Notification |
| `LatePaymentReceived` (`orderId`, `amount`) | Payment, khi tiền VNPay về sau khi đơn hết hạn/huỷ (thay cho `PaymentSucceeded`, đã tạo yêu cầu hoàn) | Order (`paymentStatus` → `REFUND_PENDING`, không hồi sinh đơn) |
| `DeliveryAssigned` | Delivery | Notification |
| `DeliveryStatusChanged` | Delivery | Order, Notification (chỉ `FAILED`) |
| `CodCollected` | Delivery | Payment (PBL6-19) |
| `ReviewCreated` | Review | Product (Notification chờ payload có `shopId`/`sellerId`) |
| `ReturnRequested` / `ReturnResolved` | Order | Payment, Product, Notification |
| `UserBehaviorTracked` | Recommendation (view), Cart (add_to_cart), Order (purchase) | Recommendation |

`ProductCreated` and `ProductUpdated` schema v4 carry integer `price`/`maxPrice` and
variant prices in VND minor units, plus ISO `currency: "VND"` at product and variant
level. VND has zero fractional minor units. Consumers must use the currency field
when mapping prices into order or payment amounts.

Order phát `CartItemsPurchased` cùng transaction chuyển đơn VNPay sang `PENDING`
sau khi nhận `PaymentSucceeded`. Cart chỉ xoá những dòng khớp sản phẩm, biến thể
và `updatedAt` tại lúc đặt hàng. Kiểm tra giỏ có thể cập nhật giá và gian hàng
mà vẫn giữ `updatedAt`. Cart gắn phiên bản cho dòng Redis cũ khi Order đọc giỏ
để đặt đơn. Gửi lại sự kiện vẫn giữ các dòng người mua đã sửa số lượng hoặc
thêm lại sau đó.

#### Triển khai và rollback dọn giỏ VNPay

- Merge #66 vào `dev` trước PR #76 để schema Order áp dụng V15, V16 rồi mới
  đến V17 và V18. Cập nhật PR #76 theo `dev` sau khi #66 merge.
  [PR #66](https://github.com/maousekai/VMarket/pull/66)
- Triển khai Cart trước để `cart.events` nhận `CartItemsPurchased`, sau đó
  Payment để phục vụ `GET /api/payments/methods`, rồi Order.
- Khi rollback, dùng bản Order trước #76 đã có V15/V16. Giữ cột nullable
  `order_items.cart_updated_at`, bảng `checkout_attempts` và lịch sử V17/V18 để
  lần triển khai lại dùng đúng schema. Sau khi hoàn nguyên Order, chờ outbox và
  hàng đợi `cart.events` xử lý hết `CartItemsPurchased` đã phát sinh rồi hoàn
  nguyên Cart. Giữ hàng đợi để
  xử lý lại khi khôi phục consumer nếu phải hoàn nguyên Cart sớm hơn.
  Đối soát các đơn VNPay được thanh toán sau khi hoàn nguyên Order vì bản
  Order cũ có thể để lại các dòng đã mua trong giỏ.
- Nếu cần hoàn nguyên Payment, hoàn nguyên Order và các bản web/mobile đang
  gọi `GET /api/payments/methods` trước để các bản đang chạy có endpoint tương
  thích.
- Đơn đang chờ VNPay vẫn giữ sản phẩm trong giỏ. Người mua có thể đặt thêm đơn
  và giữ thêm tồn kho đến khi đơn chờ được thanh toán hoặc huỷ. Order đặt
  timeout kết nối và đọc là 2 giây khi kiểm tra phương thức. Nếu cuộc gọi lỗi,
  Order đối soát đơn đã commit. Khi chưa có đơn, Order đóng khóa checkout trước
  khi trả `VNPAY_UNAVAILABLE` để khách có thể chuyển sang COD bằng khóa mới.

### 5.1. `ShopApproved` / `ShopSuspended` (PBL6-14)

Shop Service phát khi Admin duyệt / đình chỉ gian hàng (FR-SHOP-04). Record Java:
`com.vmarket.events.ShopApproved` / `ShopSuspended`. Phát **sau khi commit** nên không
có sự kiện "ma" cho thay đổi bị rollback; đổi lại là tối đa một lần (xem §7).

```json
{ "eventType": "ShopApproved", "payload": {
    "shopId": "01JBQ9YDX7K3M8N5P2R4T6V8W0",
    "ownerId": "01JBQ9YDX7K3M8N5P2R4T6V8W1",
    "shopName": "Tiệm Gốm Hội An",
    "approvedBy": "01JBQ9YDX7K3M8N5P2R4T6V8WA",
    "reinstated": false } }

{ "eventType": "ShopSuspended", "payload": {
    "shopId": "01JBQ9YDX7K3M8N5P2R4T6V8W0",
    "ownerId": "01JBQ9YDX7K3M8N5P2R4T6V8W1",
    "shopName": "Tiệm Gốm Hội An",
    "suspendedBy": "01JBQ9YDX7K3M8N5P2R4T6V8WA",
    "reason": "Bán hàng giả" } }
```

| Trường | Ý nghĩa |
|---|---|
| `ownerId` | userId chủ gian hàng — Auth cấp / giữ vai trò SELLER cho người này |
| `reinstated` | `false` = duyệt hồ sơ mới (hoặc hồ sơ gửi lại); `true` = gỡ đình chỉ. Product xử lý như nhau (hiện sản phẩm), Notification gửi nội dung khác nhau |
| `reason` | Lý do đình chỉ Admin nhập (luôn có) |

Thời điểm duyệt / đình chỉ = `timestamp` của envelope. Từ chối hồ sơ và gửi lại hồ sơ
**không** phát sự kiện (SRS §8.1 không định nghĩa).

Auth Service (PBL6-27) nghe `ShopApproved` trên queue riêng `auth.events.v1` để cấp
vai trò `SELLER` cho `ownerId`. Consumer idempotent: cấp lại role đã có là no-op, và
xử lý cả `reinstated=true`. `ShopSuspended` **không** thu hồi role — người bán vẫn
đăng nhập được để xem lý do và hồ sơ, nhưng API gian hàng từ chối thao tác khi shop
không `ACTIVE`. Queue khai báo với `EVENTS_LISTEN=true`; test tắt consumer bằng
`EVENTS_LISTEN=false`.

### 5.2. `UserBehaviorTracked` (PBL6-24 consumer, PBL6-37 producers)

Recommendation nhận sự kiện; producer được bổ sung ở PBL6-37. Browser không bao giờ
nói chuyện trực tiếp với broker: mọi sự kiện đều do một service tin cậy phát.

| action | Producer | Thời điểm |
|---|---|---|
| `view` | Recommendation (`POST /api/ai/recommendations/events`, bắt buộc JWT) | Người dùng đã đăng nhập mở trang chi tiết sản phẩm; `userId` = `sub` của token |
| `add_to_cart` | Cart (`BehaviorTracker`, best-effort, bất đồng bộ) | Sau khi thêm vào giỏ lưu thành công |
| `purchase` | Order (outbox trong `OrderDeliveryBridge`) | Đơn chuyển sang `DELIVERED` (cả COD và trả trước); mỗi sản phẩm khác nhau trong đơn một sự kiện |

Quy tắc nghiệp vụ purchase (chốt ở PBL6-37): đơn huỷ hoặc hoàn trước khi giao không
bao giờ phát; trả hàng/hoàn tiền sau khi giao không thu hồi sự kiện. Recommendation vẫn
bỏ qua `OrderPlaced`/`OrderStatusChanged`, không suy ra purchase từ chúng.

```json
{
  "eventId": "e4a8ec14-5b55-42be-95df-28c2c2a22ad0",
  "eventType": "UserBehaviorTracked",
  "timestamp": 1791878400000,
  "payload": {
    "userId": "buyer-1",
    "productId": "product-1",
    "action": "view"
  }
}
```

- Routing key phải là `UserBehaviorTracked`; eventId là UUID; timestamp là epoch
  millis nguyên không âm trong miền BIGINT có dấu. Payload chỉ gồm ba trường trên.
- userId/productId là chuỗi 1–128 ký tự, không rỗng, không có khoảng trắng đầu/cuối,
  control characters hoặc `/`, `\\`, `?`, `#`; `.` và `..` không hợp lệ.
- action chỉ nhận `view`, `add_to_cart`, `purchase`. Không nhận cancellation action
  và không suy diễn `OrderPlaced`/`OrderStatusChanged` thành purchase.
- Consumer giữ nguyên queue `recommendation.events`, DLX/DLQ arguments và binding
  cũ; thêm binding này sau khi Flyway V3 đã chạy. Ghi `processed_event` và `user_event`
  trong cùng transaction rồi ACK. Event trùng không tạo thêm history; giữ history
  ngay cả khi product projection chưa tới. Retry hai lần cho lỗi tạm thời, sau đó DLQ.
- Từng event hợp lệ được giữ để làm dữ liệu lịch sử; ranking chỉ tính một tương tác
  cho mỗi cặp user/product và một vote cho mỗi peer, không nhân điểm theo số view.
- Flyway V4 bổ sung index tuổi history và bảng suppression cho xóa tài khoản.
  History dùng cửa sổ 90 ngày theo timestamp gốc và đồng hồ PostgreSQL; event cũ hơn
  được ACK/bỏ qua, không tạo receipt/history. Timestamp vượt quá 30 giây trong tương
  lai vào DLQ. Replay phải giữ nguyên timestamp/eventId, không đổi timestamp thành hiện tại.
- `manage.py cleanup` chạy hằng ngày: xóa history hết 90 ngày trước, rồi receipt quá
  30 ngày không còn history tham chiếu. Receipt của history còn hiệu lực luôn được giữ.
  Query history/peer/purchase cũng lọc 90 ngày kể cả khi cleanup bị trễ; cache có thể trễ 60 giây.
- Operator có quyền DB dùng `manage.py erase-user --user-id <id> --confirm-erasure`
  theo runbook README: xóa history/receipt cùng transaction và giữ hash suppression
  để replay không khôi phục dữ liệu. Account ID bị suppression vĩnh viễn, không tái sử dụng.
  Đây không phải public API hay luồng tự động xóa tài khoản liên service. Batch training,
  producer view/add-to-cart/purchase thực tế và kiểm thử client-to-consumer vẫn ngoài phạm vi.

## 6. Kiểm thử end-to-end

Luồng: **Product Catalog (Java)** phát → **AI Search (Python)** nhận.

1. Khởi động RabbitMQ: `docker compose up -d rabbitmq`.
2. Chạy product-service (`mvnw spring-boot:run`) và consumer cần kiểm tra (ai-search-service /
   recommendation-service: `uvicorn main:app`).
3. Kiểm tra queue đã được khai báo TRƯỚC khi phát event:
   `rabbitmqctl list_bindings source_name routing_key destination_name` — phải thấy
   `ai-search.events.v2` / `recommendation.events` bind với `ProductCreated`. Thiếu binding ⇒
   outbox sẽ park event (xem §7).
4. Đồng bộ một `ShopApproved`, sau đó tạo sản phẩm qua API Seller thật.
5. Quan sát `ProductCreated` schema v4 trong AI Search; event giữ nguyên `eventId`
   khi outbox phải gửi lại.

## 7. Lưu ý / hướng phát triển sau

- **Retry + DLQ** (NFR-REL-02): listener retry thêm 2 lần với exponential backoff,
  sau đó chuyển thông điệp vào `{queue}.dead` qua exchange `vmarket.events.dlx`.
- **Transactional outbox**: Product Catalog ghi domain data và outbox trong cùng
  Mongo transaction; worker atomic-claim từng message, chờ publisher confirm và
  kiểm tra returned message trước khi đánh dấu đã phát. Lỗi được retry với
  exponential backoff, tối đa `app.outbox.max-attempts` (mặc định 10) lần; vượt ngưỡng
  (hoặc park tạm thời vì unroutable) bị đánh dấu DEAD và NGỪNG retry để tránh retry vô
  hạn im lặng (vd chưa có consumer nào bind routing key). Event DEAD nằm lại collection
  `catalog_outbox` để re-drive thủ công. Metric cảnh báo (exposed qua
  `/actuator/metrics`; gauge được Micrometer đọc lại mỗi lần scrape):
  `vmarket.outbox.pending` (số event chờ), `vmarket.outbox.dead.total` (số event DEAD),
  `vmarket.outbox.retry` (số lần retry có lease), `vmarket.outbox.dead` (event vừa bị
  park/DEAD, tag `reason=no_route` khi broker từ chối route).
- **Idempotency**: consumer nên dựa vào `eventId` để tránh xử lý trùng (vd khi retry).
- **Phá phiên bản schema**: khi payload thay đổi, giữ tương thích ngược hoặc bump
  version và thống nhất với các service nhận trước khi deploy.

## Payment integration (PBL6-19)

- `PaymentFailed(orderId, reason)`: `RETRYABLE` keeps an order awaiting payment;
  `EXPIRED`/`CANCELLED` cancels the awaiting order and releases inventory.
- `CodCollected(orderId, buyerId, amount, reference)`: Delivery publishes only after
  assigned-shipper authorization and collection of the trusted order amount.
  Payment records collection idempotently by order/reference; it does not emit online
  `PaymentSucceeded` for COD or change the delivered order back to pending.
- Order and Payment SQL outboxes enable `app.events.confirmed-publication=true`,
  correlated publisher confirms and mandatory returns. Nack, timeout and missing route
  preserve the SQL row. Retries may carry a new envelope id: these consumers deduplicate
  by business order/payment state under database locks.

## 8. Contract Product Catalog bổ sung

- Product nhận `ReviewCreated(reviewId, productId, ratingAverage, ratingCount, revision)`;
  payload mang aggregate mới nhất để xử lý lặp không cộng điểm hai lần. `revision` tăng
  dần theo sản phẩm (cấp dưới khoá DB của Review Service); Product chỉ áp dụng bản tin có
  revision lớn hơn `ratingRevision` đã lưu, **không** so timestamp envelope vì đồng hồ các
  replica có thể lệch. Bản tin cũ chưa có `revision` được đọc thành `0` và chỉ áp dụng khi
  sản phẩm chưa từng nhận bản có revision (theo quy tắc timestamp cũ).
  Review Service (PBL6-22) phát qua outbox khi có đánh giá mới **và** khi admin
  ẩn/khôi phục đánh giá — dù tên là `ReviewCreated`, ý nghĩa thực tế là "aggregate điểm
  của sản phẩm đã thay đổi" (có thể đổi tên thành `ProductRatingChanged` ở ticket sau).
  Aggregate chỉ tính đánh giá đang hiển thị, được tính lúc phát dưới khoá theo sản phẩm
  nên nhiều replica vẫn cho bản tin có revision lớn nhất khớp dữ liệu đã commit. Điểm gian hàng chưa
  có sự kiện — tính on-the-fly qua `GET /api/reviews/shops/{shopId}/summary`.
- Product nhận `OrderStatusChanged`; trạng thái `CANCELLED` hoàn giữ kho, còn đơn
  COD chuyển sang `CONFIRMED`/`PREPARING` sẽ chốt kho. Thanh toán online tiếp tục
  chốt qua `PaymentSucceeded` theo FR-PROD-02.
- Product nhận `ReturnResolved(returnId, orderId, restock, items)` và chỉ nhập lại
  hàng khi `restock=true`; `returnId` là khóa idempotency.
- Shop Service bootstrap/reconcile projection qua endpoint nội bộ
  `POST /api/products/internal/shop-access/reconcile`, tối đa 500 shop mỗi trang.
  Snapshot cũ hơn `updatedAt` hiện có sẽ bị bỏ qua.
