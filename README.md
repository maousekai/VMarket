# VMarket (PBL6)

Nền tảng thương mại điện tử đa người bán tích hợp AI — xây dựng theo **kiến trúc microservices** hướng sự kiện (xem [SRS](docs/SRS-VMarket.md)).

## Kiến trúc tổng quan

```
Web (5173, có /admin) ─┐
                       ├──> API Gateway (8080) ──> các service nghiệp vụ (Spring Boot)
Mobile (Expo)         ─┘         │                        │
                                 │                    Event Bus (RabbitMQ)
                                 ▼                        ▼
                      JWT / Rate limit            AI services (FastAPI)
```

- Mọi request từ client đi qua **API Gateway** (định tuyến, xác thực JWT).
- Các service giao tiếp đồng bộ qua REST, bất đồng bộ qua **RabbitMQ**.
- **Database-per-service**: mỗi service sở hữu CSDL riêng (đọc ghi qua API/sự kiện, không truy cập chéo).

## Cấu trúc repo

```
VMarket/
├── services/                  # Toàn bộ microservice (Maven multi-module)
│   ├── pom.xml                # Parent POM - quản lý version chung (Boot/Cloud/Lombok)
│   ├── mvnw                   # Maven Wrapper dùng chung (build từ đây cho cả 13 module)
│   ├── shared-events/         # Thư viện định nghĩa sự kiện RabbitMQ dùng chung
│   ├── shared-media/          # Thư viện dùng chung cho upload/kiểm tra ảnh (MinIO)
│   ├── api-gateway/           # Spring Cloud Gateway (8080)
│   ├── auth-service/          # Xác thực, phân quyền RBAC (8081, PostgreSQL)
│   ├── user-service/          # Hồ sơ, sổ địa chỉ, đổi mật khẩu, Admin quản lý người dùng (8082, PostgreSQL)
│   ├── shop-service/          # Gian hàng (8083, PostgreSQL)
│   ├── product-service/       # Danh mục, sản phẩm, tồn kho (8084, MongoDB)
│   ├── cart-service/          # Giỏ hàng (8085, Redis)
│   ├── order-service/         # Đơn hàng, trả hàng (8086, PostgreSQL)
│   ├── payment-service/       # Thanh toán VNPay/COD (8087, PostgreSQL)
│   ├── delivery-service/      # Giao hàng, định vị shipper (8088, PostgreSQL)
│   ├── review-service/        # Đánh giá sản phẩm (8089, PostgreSQL)
│   ├── notification-service/  # Thông báo, email, FCM (8090, MongoDB)
│   ├── ai-search-service/     # FR-SRCH-01–06 (8100, FastAPI + Elasticsearch + CPU PyTorch)
│   ├── recommendation-service/# Gợi ý sản phẩm (8101, FastAPI + PostgreSQL + Redis)
│   └── chatbot-service/       # Chatbot RAG (8102, FastAPI + MongoDB)
├── frontend/                  # Web người dùng + trang quản trị /admin (React + Vite, cổng 5173)
├── mobile/                    # App Android/iOS (React Native + Expo): người mua và shipper
├── shared/delivery/           # Nguồn duy nhất cho nhãn trạng thái/khu giao hàng (sinh bản sao cho web, mobile, delivery-service)
├── .github/workflows/         # CI/CD - mỗi service một workflow riêng
│   ├── service-ci.yml         # Reusable workflow: test + build image (dùng chung)
│   └── <ten-service>.yml      # File gọi, trigger theo thư mục của service đó
├── scripts/                   # Script quản lý dự án (vmarket.cmd, new-service.cmd, check-env...)
│   └── seed-demo-data/        # Seed dữ liệu mẫu qua API thật (tài khoản, shop, sản phẩm, đơn...)
├── infra/                     # Cấu hình hạ tầng (init script PostgreSQL, logging/monitoring...)
├── docs/
│   ├── SRS-VMarket.md         # Đặc tả yêu cầu
│   ├── openapi/               # API contract (OpenAPI 3.1) của 14 service
│   ├── event-bus.md           # Sự kiện RabbitMQ giữa các service
│   ├── search-contract.json   # Contract Search dùng chung Python/Java/nginx
│   └── templates/             # Template Dockerfile + CI/CD + .env cho service mới
├── perf/                      # Kiểm thử hiệu năng (k6) theo NFR của SRS
├── worklogs/                  # Công việc, kiểm chứng và giới hạn theo ticket/PR
├── docker-compose.yml         # Hạ tầng + toàn bộ service cho dev
└── CONTRIBUTING.md            # Quy ước branch/commit/PR
```

Mỗi service trong `services/` là một đơn vị **độc lập**: có `Dockerfile`,
`.env.example` / `.env.prod.example` và workflow CI riêng — build, test, đóng gói
tách rời với các service khác.

## Yêu cầu môi trường

| Công cụ  | Phiên bản | Ghi chú                                  |
| -------- | --------- | ---------------------------------------- |
| JDK      | 17+       | Eclipse Temurin khuyến nghị              |
| Node.js  | 20+       | Cho frontend                             |
| Docker   | mới nhất  | Docker Desktop (WSL2 backend)            |
| Python   | 3.12+     | Chỉ khi chạy AI service ngoài Docker     |
| Git      | mới nhất  | —                                        |

> Không cần cài Maven (mỗi service có sẵn Maven Wrapper `mvnw`).

Khi chạy `mvn wrapper:wrapper` trong `services/`, kiểm tra lại `mvnw.cmd` vì lệnh này
có thể ghi đè phần xử lý dành cho thư mục `MAVEN_USER_HOME` thông thường trên Windows.
Có thể kiểm tra bằng `.\mvnw.cmd -v` trên Windows với `MAVEN_USER_HOME` trỏ tới một
thư mục không phải liên kết.

## Chạy hạ tầng (tối ưu tài nguyên)

Từ thư mục gốc, tạo `.env` từ `.env.example` nếu chưa có. `MINIO_ROOT_USER` và
`MINIO_ROOT_PASSWORD` là **bắt buộc** vì MinIO chạy mặc định cùng hạ tầng (lưu ảnh
đại diện / logo / ảnh bìa). Container `minio` từ chối khởi động khi thiếu một trong
hai và password phải dài ít nhất 8 ký tự; không có credential mặc định. Giữ nguyên
`.env` đã cấu hình, không ghi đè credentials đang sử dụng.

`AUTH_JWT_SECRET` và `INTERNAL_API_KEY` cũng không có giá trị mặc định trong
`docker-compose.yml`: thiếu thì các service dùng chúng (auth, user, shop, product,
cart, order, payment, delivery, gateway, chatbot) dừng lúc khởi động thay vì chạy bằng secret công khai.
Nếu `.env` có từ trước, thêm hai biến này theo `.env.example` (tối thiểu 32 ký tự;
môi trường thật dùng chuỗi ngẫu nhiên).

```bash
# Bộ nhẹ mặc định (~1.75GB RAM): PostgreSQL + MongoDB + Redis + RabbitMQ + MinIO
docker compose up -d postgres mongo mongo-init-replica redis rabbitmq minio

# Chỉ định lẻ khi cần
docker compose up -d postgres redis

# AI Search + Gateway; Compose starts only their required dependencies.
# Keyword search chạy được khi chưa có model; image search cần weights + reindex có calibration,
# text semantic là opt-in (TEXT_EMBEDDING_ENABLED) — xem services/ai-search-service/README.md
docker compose --profile search up -d --build ai-search-service api-gateway

# Recommendation (gợi ý trang chủ, sản phẩm tương tự): migrate Flyway -> service -> nạp catalog
docker compose up -d --build recommendation-service recommendation-init api-gateway

# Loki + Promtail + Prometheus + Grafana (~0.9GB) chỉ bật khi cần xem log/dashboard
docker compose --profile monitoring up -d

# Xoá sạch khi không dùng nữa
docker compose down -v
```

Mỗi container có giới hạn RAM (`mem_limit`). Với cấu hình AI Search, trần toàn
dự án là **7,000,000,000 byte**, gồm các service khác và overhead Docker/WSL;
cap riêng từng container chưa chứng minh toàn bộ stack nằm trong trần này.
Cấu hình WSL2 qua `~/.wslconfig` và áp dụng sau khi `wsl --shutdown` rồi mở lại
Docker Desktop. Xem [giới hạn kiểm chứng Search](services/ai-search-service/VERIFICATION.md).

Sau khi `docker compose up -d` lần đầu, PostgreSQL tự tạo đủ CSDL cho từng service: `vmarket_auth`, `vmarket_user`, `vmarket_shop`, `vmarket_order`, `vmarket_payment`, `vmarket_delivery`, `vmarket_review`, `vmarket_recommendation` (MongoDB/Redis tự khởi tạo khi dùng).

## Logging & Monitoring (xem log / dashboard tập trung)

Thay vì `docker logs` từng container, cả nhóm xem log và metrics của mọi service ở
**một chỗ là Grafana**. Bộ này nằm trong profile `monitoring` (~0.9GB RAM), chỉ bật khi cần:

```bash
docker compose --profile monitoring up -d      # hoặc: scripts\vmarket.cmd infra-monitoring
```

| Công cụ    | Địa chỉ                  | Dùng để                                                        |
| ---------- | ------------------------ | -------------------------------------------------------------- |
| Grafana    | http://localhost:3001    | Dashboard + xem log. Xem không cần đăng nhập (sửa: `admin`/`admin`) |
| Prometheus | http://localhost:9090    | Kiểm tra service nào đang được scrape: trang **Status → Targets** |
| Loki       | http://localhost:3100    | Kho log, chỉ có API — xem qua Grafana                          |

> Ba cổng trên chỉ bind vào `127.0.0.1` (chỉ mở được từ chính máy chạy Docker). Loki không có
> xác thực, Grafana cho xem ẩn danh, mà log dev chứa mã OTP / mã đặt lại mật khẩu
> (`AUTH_EMAIL_PROVIDER=log`) — **không** đổi `MONITORING_BIND_ADDRESS` thành `0.0.0.0` trên máy
> mà người khác truy cập được qua mạng.

```
service Spring Boot ──/actuator/prometheus──> Prometheus ─┐
container stdout (JSON) ──> Promtail ──> Loki ────────────┴─> Grafana
```

### Xem dashboard

Mở http://localhost:3001 — trang chủ chính là dashboard **VMarket - Services Overview**
(cũng nằm ở *Dashboards → VMarket*):

- **Trạng thái UP / DOWN** và **Uptime** của từng service.
- **Request rate** (req/s), **Error rate** (% response 5xx), thời gian phản hồi trung bình, JVM heap.
- **Số dòng log WARN / ERROR** theo thời gian và khung **log tập trung** ở cuối trang.

Chọn service ở ô **Service** phía trên; gõ vào ô **Tìm trong log** để lọc log theo chuỗi
(ví dụ một email, một mã đơn hàng).

### Xem / tìm log

Dùng khung log trong dashboard, hoặc vào **Explore** (biểu tượng la bàn) → chọn datasource
**Loki** rồi gõ truy vấn LogQL:

```logql
{service="auth-service"}                              # toàn bộ log của 1 service
{service="auth-service", level="ERROR"}               # chỉ dòng ERROR
{service=~".+-service", level=~"WARN|ERROR"}          # WARN/ERROR của mọi service
{service="user-service"} |= "NullPointerException"    # lọc theo chuỗi
{service="auth-service"} | json | logger_name=~".*OtpService"   # lọc theo field JSON
```

Nhãn có sẵn: `service` (tên service trong `docker-compose.yml`, kể cả `postgres`,
`rabbitmq`...), `container`, `level` (chỉ có với service Spring Boot). Log giữ 7 ngày.

### Cần biết

- **Log JSON chỉ bật trong container** (biến `LOGGING_STRUCTURED_FORMAT_CONSOLE=logstash`
  trong Dockerfile). Chạy local bằng `mvnw` vẫn là log text dễ đọc như cũ.
- **Log chỉ gom từ container.** Service chạy local bằng `mvnw` không có log trên Loki
  (xem ở cửa sổ console của nó), nhưng **metrics vẫn có**: Prometheus scrape chúng qua
  `host.docker.internal:<port>`. Service chưa chạy sẽ hiện **DOWN** trên dashboard — đúng như thiết kế.
- **Container hoá thêm một service:** thêm block vào `docker-compose.yml` như bình thường
  (log tự được gom), rồi đổi target của nó trong
  [`infra/monitoring/prometheus/prometheus.yml`](infra/monitoring/prometheus/prometheus.yml)
  từ `host.docker.internal:<port>` sang `<tên-service>:<port>`.
- **Service mới** cần 3 thứ để lên dashboard: dependency `micrometer-registry-prometheus`,
  `prometheus` trong `management.endpoints.web.exposure.include`, và mở
  `/actuator/prometheus` trong `SecurityConfig` (nếu service có Spring Security).
- Thêm dashboard: thả file `.json` vào `infra/monitoring/grafana/dashboards/`.

## Chạy một service (ví dụ Auth)

```bash
cd services/auth-service
..\mvnw.cmd spring-boot:run       # Windows (Maven Wrapper đặt ở services/)
# ../mvnw spring-boot:run         # macOS/Linux
```

Mỗi service đọc cấu hình từ biến môi trường (đã có giá trị dev mặc định khớp compose): `DB_HOST`, `DB_PORT`, `DB_NAME`, `RABBITMQ_HOST`...

> **Tối ưu khi dev local:** chỉ chạy **API Gateway + các service bạn đang làm**. Không cần bật hết 14 service.

## Tài khoản admin mẫu (chỉ dev)

Khi auth-service chạy với profile `dev` (mặc định của `mvnw spring-boot:run` và của
docker compose), `DevAdminSeeder` tạo sẵn một tài khoản quản trị cho giao diện `/admin`:

| Email | Mật khẩu | Username | Vai trò |
|---|---|---|---|
| `admin@vmarket.local` | `DEV_ADMIN_PASSWORD` (để trống = sinh ngẫu nhiên) | `admin.vmarket` | `ADMIN` |

- Seeder chạy bằng **code** (`@Profile("dev")`), không còn migration Flyway trong `db/dev`.
  DB dev từng chạy seed cũ vẫn migrate được vì `application.yml` bỏ qua đúng repeatable
  migration đã mất (`repeatable:missing`), không bỏ qua migration `V*`.
- Đặt `DEV_ADMIN_PASSWORD` trong `.env` (hoặc biến môi trường) để có mật khẩu cố định.
  Để trống thì lần chạy đầu seeder sinh mật khẩu ngẫu nhiên và ghi ra log `WARN`; đổi mật
  khẩu trong DB sau đó thì seeder không ghi đè.
- Seeder idempotent: email **hoặc** username đã tồn tại (kể cả tạo tay) thì giữ nguyên,
  không nâng quyền tài khoản đó. Production không có bean này nên không bao giờ tạo tài khoản.
- Muốn cấp quyền admin cho tài khoản khác khi dev: thêm dòng vào `user_roles` của DB `vmarket_auth`.

## AI Search — PBL6-21

[README AI Search](services/ai-search-service/README.md) hướng dẫn setup, API,
calibration, rebuild/recovery và kiểm thử nhanh khi chưa có ảnh sản phẩm thật.
Service chạy ở cổng 8100, public API qua gateway `/api/ai/search`; phụ thuộc
Product Catalog, RabbitMQ, Elasticsearch và MinIO-compatible storage.

Embedding mặc định dùng CPU PyTorch MobileNetV3 Small. LLM mở rộng từ khóa dùng
provider tương thích OpenAI do operator chọn trong `.env`; thiếu URL/model/key
hoặc chưa cho phép gửi từ khóa ra ngoài thì tìm kiếm từ khóa vẫn chạy bằng
Elasticsearch. FR-SRCH-06 bổ sung text embedding bằng multilingual-e5-small trong
container nội bộ `ai-search-text`, dùng chung image/code với Search. Elasticsearch,
Search API, text encoder và bước đồng bộ catalog ban đầu đều ở `docker-compose.yml`;
Gateway gọi `http://ai-search-service:8100`, không cần file Compose bổ sung.
`ai-search-init` đồng bộ snapshot Product thật vào index khi khởi động, giữ nguyên
index/calibration hiện có. Thiếu calibration hợp lệ thì Search tiếp tục tìm từ khóa.
Không cần Recommendation Service. Ollama native/container vẫn là tùy chọn cho LLM.

Image search cần weights đã xác minh và calibration hợp lệ trước khi chạy.
Giới hạn/error/path dùng [contract chung](docs/search-contract.json); các thay đổi
phải sinh lại constants/config bằng `python scripts/generate-search-contract.py`.
[Worklog PBL6-21](worklogs/PBL6-21.md) ghi nội dung PR và kết quả đã kiểm chứng;
[VERIFICATION.md](services/ai-search-service/VERIFICATION.md) ghi các acceptance gate còn lại.

## Chạy API Gateway

```bash
cd services/api-gateway
..\mvnw.cmd spring-boot:run       # cổng 8080
```

Gateway định tuyến theo prefix: `/api/auth/**` → auth-service, `/api/products/**` → product-service... (xem `application.yml` của gateway; có thể đổi URL đích bằng biến `AUTH_SERVICE_URL`, `PRODUCT_SERVICE_URL`...).

## Build & test toàn bộ backend (multi-module)

```bash
cd services
.\mvnw.cmd test                   # chạy test cả 13 module một lệnh
.\mvnw.cmd clean package -DskipTests
```

Version Spring Boot / Spring Cloud / Lombok quản lý tập trung ở `services/pom.xml` — nâng cấp chỉ cần sửa 1 nơi.

## Scripts tiện lợi (Windows)

```bash
scripts\vmarket.cmd infra                  # bật hạ tầng nhẹ
scripts\vmarket.cmd infra-search           # chạy Search + Gateway và các dependency cần thiết
scripts\vmarket.cmd core                   # chạy gateway + auth + user
scripts\vmarket.cmd service order-service  # chạy 1 service bất kỳ
scripts\vmarket.cmd fe                     # chạy frontend
scripts\vmarket.cmd build                  # build toàn bộ backend
scripts\vmarket.cmd test                   # test toàn bộ backend
scripts\vmarket.cmd stop                   # tắt các process Java
```

## Build Docker cho từng service

Build context là **thư mục gốc repo** (Dockerfile cần parent POM):

```bash
docker build -f services/auth-service/Dockerfile -t vmarket-auth-service .
```

Dockerfile của các service Spring Boot sinh ra từ cùng một template
([`docs/templates/Dockerfile.springboot`](docs/templates/Dockerfile.springboot)):
3 stage — tải dependency (cache riêng theo `pom.xml`) → build jar bằng Maven →
chạy bằng JRE slim với user thường. Sửa code Java rồi build lại chỉ mất ~14 giây
vì layer dependency được dùng lại.

AI Search dùng Dockerfile Python riêng, cũng build từ gốc repo; weights/private
env không nằm trong image. Xem [hướng dẫn container Search](services/ai-search-service/README.md#events-failure-recovery-and-memory).

Chạy container riêng lẻ bằng file `.env` của service:

```bash
cp services/auth-service/.env.example services/auth-service/.env
docker run --env-file services/auth-service/.env -p 8081:8081 vmarket-auth-service
```

## CI/CD

Mỗi service có một workflow riêng trong `.github/workflows/`, **trigger theo đường
dẫn**: sửa `services/auth-service/**` thì chỉ CI của auth-service chạy. Toàn bộ
logic của các service Java nằm ở một *reusable workflow* dùng chung (`service-ci.yml`):

| Job     | Làm gì                                                                    |
| ------- | ------------------------------------------------------------------------- |
| `test`  | `mvnw -pl <service> -am test` — chỉ test module của service đó             |
| `image` | Build Docker image của service đó + smoke test (không cần DB/RabbitMQ)     |

AI Search có [workflow riêng](.github/workflows/ai-search-service.yml): unit/audit,
Elasticsearch integration và Docker build chạy ở các job tách biệt. Workflow
env-consistency kiểm tra cả các file được sinh từ Search contract để chặn drift.
AI Chatbot cũng có [workflow riêng](.github/workflows/chatbot-service.yml): unit/audit,
MongoDB integration và Docker build.

Các workflow còn lại:

| Workflow | Làm gì |
| -------- | ------ |
| [`frontend`](.github/workflows/frontend.yml) | lint, prettier, unit test, build và e2e đăng nhập |
| [`mobile`](.github/workflows/mobile.yml) | lint, prettier, jest, `expo-doctor`, `expo export` Android |
| [`payment-flow`](.github/workflows/payment-flow.yml) | chạy thật order, payment, product để kiểm tra race trong luồng đặt hàng–thanh toán |
| [`env-consistency`](.github/workflows/env-consistency.yml) | `.env` các service khớp nhau, file sinh từ Search contract không lệch |

Mặc định pipeline **chỉ build image, chưa push lên registry** nên chưa cần khai báo
secret nào. Khi nhóm chốt registry thì bật bằng cách bỏ comment vài dòng — xem
[`docs/templates/README.md`](docs/templates/README.md).

## Thêm service mới

```powershell
# Sau khi tạo skeleton Spring Boot trong services/<tên-service>:
scripts\new-service.cmd -Name order-service -Port 8086            # PostgreSQL
scripts\new-service.cmd -Name product-service -Port 8084 -Store mongo
scripts\new-service.cmd -Name cart-service -Port 8085 -Store redis
```

Script gắn sẵn Dockerfile, workflow CI và file `.env` dev/prod theo đúng chuẩn
chung. Chi tiết: [`docs/templates/README.md`](docs/templates/README.md).

## Chạy frontend

```bash
cd frontend
npm install
npm run dev                       # http://localhost:5173
```

Dev server tự proxy `/api` sang gateway `http://localhost:8080` (xem
`vite.config.js`), nên không cần `.env`. Chỉ copy `.env.example` thành `.env`
khi muốn đổi đích proxy (`VITE_DEV_API_TARGET`).

Hoặc chạy frontend bằng Docker (image tự build, phục vụ bằng nginx):

```bash
docker compose up -d --build frontend   # http://localhost:5173
```

Trong container, nginx vừa phục vụ file tĩnh (SPA fallback cho react-router)
vừa **reverse proxy `/api/*` sang API Gateway** — browser gọi cùng origin nên
không dính CORS. Đổi đích proxy bằng biến `API_GATEWAY_URL` trong `.env`
(runtime, **không cần build lại image**).

Trang chủ gọi `GET /api/auth/health` **qua gateway** — hiển thị "kết nối API thành công" khi gateway + auth-service đang chạy.

Trang quản trị nằm trong cùng frontend tại `/admin`, cần đăng nhập bằng tài khoản có vai trò `ADMIN`.

## Chạy app mobile

App Android/iOS ở `mobile/` (React Native + Expo): tài khoản `SHIPPER` vào phân hệ giao hàng, các
tài khoản khác vào giao diện người mua. Cách cài, cấu hình `EXPO_PUBLIC_API_URL` và build thử xem
[README Mobile](mobile/README.md).

## Dữ liệu mẫu

`scripts/seed-demo-data/` tạo dữ liệu mẫu qua API thật (đăng ký, mở shop, duyệt, đặt hàng, giao hàng,
đánh giá...), phủ mọi trạng thái chính để test từng màn hình. Cần stack đang chạy
(`docker compose --profile search up -d`) và Node.js 18+.

```bash
# Đặt mật khẩu demo chung trước: DEMO_PASSWORD trong scripts/seed-demo-data/.env.test (không commit)
node scripts/seed-demo-data/seed.mjs          # danh mục, shop, sản phẩm
node scripts/seed-demo-data/seed-flows.mjs    # tài khoản, đơn hàng, giao hàng, trả hàng, đánh giá, giỏ hàng
```

Chi tiết và tuỳ chọn: [README seed](scripts/seed-demo-data/README.md). Danh sách tài khoản và cách
đặt/đổi mật khẩu demo: [ACCOUNTS.md](scripts/seed-demo-data/ACCOUNTS.md).

## Kiểm tra cài đặt thành công

| Đối tượng | Cách kiểm                                             | Kết quả mong đợi            |
| --------- | ----------------------------------------------------- | --------------------------- |
| Hạ tầng   | `docker compose ps`                                   | các container healthy       |
| Gateway   | `curl http://localhost:8080/actuator/health`          | `{"status":"UP"}`           |
| Auth      | `curl http://localhost:8081/api/auth/health`          | `{"status":"UP",...}`       |
| User      | `curl http://localhost:8082/api/users/health`         | `{"status":"UP",...}`       |
| User (cần token) | `curl http://localhost:8082/api/users/me`      | `401` khi chưa đăng nhập — đúng như thiết kế |
| Shop      | `curl http://localhost:8083/api/shops/health`         | `{"status":"UP",...}`       |
| Order     | `curl http://localhost:8086/actuator/health`          | `{"status":"UP"}`           |
| Product   | `curl http://localhost:8084/actuator/health`          | `{"status":"UP"}`           |
| Chatbot   | `curl http://localhost:8102/api/ai/chat/health`       | `{"status":"UP","database":"ready","knowledge":"ready",...}` |
| Shop (cần token) | `curl http://localhost:8083/api/shops/me`      | `401` khi chưa đăng nhập — đúng như thiết kế |
| Qua gateway | `curl http://localhost:8080/api/auth/health`        | `{"status":"UP",...}`       |
| Frontend  | mở `http://localhost:5173`                            | "Kết nối API thành công"    |
| RabbitMQ  | mở `http://localhost:15672`                           | đăng nhập guest/guest       |
| Monitoring | mở `http://localhost:3001` (profile `monitoring`)   | dashboard hiện service UP  |

## Tài liệu

- [SRS — Đặc tả yêu cầu](docs/SRS-VMarket.md)
- [API contract (OpenAPI) của các service](docs/openapi/README.md)
- [Event bus — sự kiện RabbitMQ](docs/event-bus.md)
- [Delivery Service](docs/delivery-service.md)
- [Khôi phục outbox](docs/outbox-recovery.md)
- [README Mobile](mobile/README.md)
- [Dữ liệu mẫu](scripts/seed-demo-data/README.md) và [tài khoản demo](scripts/seed-demo-data/ACCOUNTS.md)
- [Kiểm thử hiệu năng (k6)](perf/README.md)
- [Quy ước git/commit/PR](CONTRIBUTING.md)
- [Template Dockerfile + CI/CD cho service mới](docs/templates/README.md)
- [README Auth Service](services/auth-service/README.md)
- [README Shop Service](services/shop-service/README.md)
- [README AI Search Service — FR-SRCH-01–06](services/ai-search-service/README.md)
- [OpenAPI AI Search](docs/openapi/ai-search-service.yaml)
- [Worklog PBL6-21 — nội dung PR và kiểm chứng](worklogs/PBL6-21.md)
- [Kết quả và giới hạn kiểm chứng AI Search](services/ai-search-service/VERIFICATION.md)
- [README AI Chatbot Service — FR-BOT-01–04](services/chatbot-service/README.md)
- [OpenAPI AI Chatbot](docs/openapi/chatbot-service.yaml)
- [Worklog PBL6-18 — nội dung PR và kiểm chứng](worklogs/PBL6-18.md)
