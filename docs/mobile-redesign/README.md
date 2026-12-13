# Phương án re-design giao diện mobile VMarket

> Khảo sát ngày 08/12/2026 trên nhánh `PBL6-lan-network-mode`. Chỉ đọc mã nguồn `mobile/src`, SRS
> (`docs/SRS-VMarket.md`), `mobile/BUGS.local.md` và API backend; **không chạy app**, không sửa code.
> Phương pháp: critique theo heuristic Nielsen + checklist thị giác của skill *impeccable* (chế độ
> native Android), đối chiếu từng FR/UC của SRS.
>
> **Cập nhật 09/12/2026** sau khi pull `dev` (tới merge PR #75, 05/12): xem mục 0.
>
> **Bộ thiết kế đầy đủ:** [`mockup.html`](mockup.html) (mở bằng trình duyệt, cần `frontend/node_modules`
> để nạp font). Gồm hệ thống thiết kế (màu sáng/tối, chữ, thành phần, lưới) và **62 màn** 360 × 760:
>
> | Nhóm | Màn | Phủ SRS |
> |---|---|---|
> | Bắt đầu & đăng nhập | 01–05: đăng nhập, đăng ký, OTP, đặt lại mật khẩu, khách bị yêu cầu đăng nhập | UC-01, FR-AUTH-01/02/04 |
> | Khám phá & sản phẩm | 06–17: trang chủ (2), danh mục, tìm kiếm đang gõ, kết quả, bộ lọc, không kết quả, tìm bằng ảnh + kết quả, chi tiết SP (2), trang gian hàng | UC-03/04/21, FR-PROD-05/06, FR-SHOP-03, FR-REC-01/02, FR-SRCH-01..05 |
> | Giỏ & thanh toán | 18–26: giỏ, giỏ hết hàng + hoàn tác, giỏ trống, xác nhận đặt, chọn địa chỉ, WebView VNPay, kết quả thành công / thất bại, COD thành công | UC-05/06, FR-CART-01..03, FR-ORD-01, FR-PAY-01..04 |
> | Đơn & theo dõi | 27–34: danh sách đơn (2), chi tiết, huỷ đơn, theo dõi bản đồ, giao chưa thành công, đánh giá, trả hàng | UC-07/08/22/24, FR-ORD-02/03/06, FR-REV-01, FR-SHIP-05/06 |
> | Tài khoản & thông báo | 35–41: tài khoản, hồ sơ, đổi mật khẩu, sổ địa chỉ, thêm địa chỉ, thông báo, cài đặt thông báo | FR-USER-01..03, FR-NOTI-01/03 |
> | Trợ lý AI | 42–43: hỏi đơn + gợi ý SP, huỷ đơn có xác nhận (không có phiếu hỗ trợ trên mobile) | UC-09, FR-BOT-01..04 |
> | Shipper | 44–56: ngoài ca, trong ca, chờ nhận (mời nhận đơn), chi tiết chuyến chờ nhận, lấy hàng nhiều shop, đang giao, xác nhận COD, giao thất bại, chờ giao lại, hoàn hàng, lịch sử, tài khoản, mất GPS | UC-23, FR-SHIP-03/04/06/09 |
> | Trạng thái | 57–62: màn hiện tại (so sánh), skeleton, lỗi mạng, chế độ tối (trang chủ, giỏ, shipper) | NFR-USA-03, §7 |
>
> Mockup đã rà lại theo backend ngày 09/12 (mục 0.1): chỉ giữ thứ backend `dev` có API. Mã sinh mockup: `temp/mobile-redesign/build_mockup.py` (local, không commit).

---

## 0. Tình hình mới nhất (09/12/2026)

`git pull origin dev` → *Already up to date*: mã mobile trên `dev` **không đổi** so với lúc khảo sát,
nên phần chấm điểm và vấn đề ở mục 1–2 vẫn đúng. Thay đổi đáng kể nằm ở các PR quanh `dev`:

| PR | Trạng thái | Ảnh hưởng tới phương án |
|---|---|---|
| [#72 Fix mobile](https://github.com/maousekai/VMarket/pull/72) (`PBL6-72-mobile-fixes`, 38 file mobile) | **Đóng, chưa merge** (04/12, sau review) | Đã làm phần lớn bug trong `BUGS.local.md`: tab Tài khoản shipper, sửa nhãn tab bị cắt, tự làm mới 30s, thông báo hệ thống cục bộ (`expo-notifications`), chuông/giỏ có số trên header, lọc chuyến theo bước, COD + lần thất bại trên thẻ chuyến, tổng kết ca, **tìm bằng ảnh** (`expo-image-picker`), **Trợ lý VMarket**, lọc đơn theo trạng thái, ảnh trên thẻ đơn, tuyến đường bám đường phố (OSRM). Review còn 2 điểm phải sửa: tổng kết ca về 0 ngay khi kết thúc ca; mặc định gửi toạ độ lên máy chủ OSRM công khai |
| [#76 Giữ giỏ khi huỷ VNPay](https://github.com/maousekai/VMarket/pull/76) (`PBL6-19-vnpay-keep-cart`) | **Đang mở** | Sửa `CartScreen`/`CheckoutScreen` mobile: chỉ hiện VNPay khi `GET /api/payments/methods` trả `vnpayEnabled`; giữ món trong giỏ khi huỷ VNPay (lỗi đã ghi trong `worklogs/PBL6-19.md`); nâng bản vá Expo 58.1.1 |
| [#74 Tìm không dấu](https://github.com/maousekai/VMarket/pull/74) | Đã merge | `GET /api/products?q=` (app đang dùng) đã khớp "ca phe" = "cà phê". Gateway trả lỗi dạng `{"error":{code,message}}`, `503/504` khi service sập → app hiển thị được thông điệp rõ hơn |
| [#75 Chatbot](https://github.com/maousekai/VMarket/pull/75) | Đã merge | API trợ lý trả thêm `actions` (xem đơn, theo dõi, thanh toán, huỷ, thêm giỏ, phiếu hỗ trợ, đăng nhập), `suggestions`, thẻ sản phẩm, đánh giá 👍/👎 → màn trợ lý mobile cần hiển thị đủ các khối này |
| #73 Sửa web buyer | Đã merge | Chỉ web; tham khảo để đồng bộ: gộp nhãn trạng thái trùng trong hành trình, kết thúc theo dõi khi `409` tracking-ticket, nút trợ lý 48px trên màn hẹp |

**Hệ quả cho phương án:**

1. **Không làm lại những gì #72 đã làm.** Phần *logic* của #72 (`cartCount.js`, `NotificationCenter`,
   `roadRoute.js`, `ImageSearchScreen`, `AssistantScreen`, `ShipperAccountScreen`, bộ lọc, polling,
   tổng kết ca) giữ nguyên làm nền; re-design chỉ thay *lớp trình bày* (`ui.jsx`, layout từng màn). Phần
   UI tạm của #72 (chuông/giỏ gắn vào `MobileHeader` cũ, `BottomNav` co chữ) sẽ được `AppBar`/`NavBar`
   mới thay thế.
2. **Thứ tự merge để tránh xung đột:** #76 (đụng giỏ/checkout) → #72 đã sửa 2 điểm review và rebase lên
   `dev` → mới bắt đầu re-design. Re-design viết lại đúng các file này, làm trước sẽ conflict nặng.
3. **Checkout phải xử lý VNPay tắt** (từ #76): ẩn lựa chọn VNPay, mặc định COD — mockup/màn 5.6 cập nhật.
4. **Màn Trợ lý** (từ #75): bong bóng hội thoại + hàng chip `suggestions` + nút `actions` dưới câu trả
   lời + thẻ sản phẩm ngang + 👍/👎; không còn là hạng mục "lược bỏ".
5. **Bản đồ theo dõi** dùng tuyến bám đường của #72; cần chọn máy chủ OSRM tự host hoặc tắt mặc định để
   không gửi toạ độ người mua ra ngoài (NFR bảo mật).

---

## 0.1 Rà soát theo backend (09/12, lần 2)

Nguyên tắc: mockup chỉ vẽ thứ backend `dev` đã có API; app chỉ làm phần đó.

**Đã bỏ khỏi mockup (backend không có):**

| Màn | Bỏ | Lý do (đã kiểm tra trong `services/`) |
|---|---|---|
| 41 Cài đặt thông báo | Nhóm "Khuyến mãi", "Trả hàng"; banner thông báo đẩy | `NotificationCategory` chỉ có ORDER, PAYMENT, SHOP, SUPPORT, mỗi nhóm bật/tắt email + push. Mobile chưa đăng ký thiết bị FCM (`POST /api/notifications/devices`) nên chỉ hiện công tắc email |
| 35, 40, 43 | Phiếu hỗ trợ (mục tài khoản, thông báo mẫu, nút "Tạo phiếu hỗ trợ") | Theo yêu cầu: mobile không làm phiếu hỗ trợ |
| 55, 56 | "Tối ưu pin" | Theo yêu cầu; hướng dẫn chạy nền chỉ còn bật tự khởi động và để app mở |
| 36 | "Liên hệ hỗ trợ để đổi email" | `UpdateProfileRequest` không có email, auth-service không có API đổi email → ô email chỉ đọc |
| 02, 04, 37 | Thanh "độ mạnh mật khẩu" | Thay bằng checklist 4 điều kiện đúng regex backend (`8–32`, chữ hoa, số, ký tự đặc biệt), giống `PasswordChecklist` của web |
| 07 | "Gian hàng gần bạn", "Bán chạy ở Hải Châu" | Không có API liệt kê gian hàng; `GET /api/products` không lọc theo khu vực → chỉ "Bán chạy" |
| 09 | "Đang được tìm nhiều", gợi ý gian hàng | Không có API xu hướng; `suggestions` chỉ trả `id`, `name` sản phẩm |
| 11, 12 | Lọc "Khu vực gian hàng" | Không có tham số khu vực |
| 15, 17, 18, 29 | Phường của gian hàng, "Đã bán" của shop | `PublicShopResponse` chỉ có tỉnh/thành; không có tổng đã bán |
| 22, 25 | VNPay tắt, "giữ món trong giỏ", "Đổi sang COD" | PR #76 chưa merge; không có API đổi phương thức của đơn đã tạo |
| 27, 31 | Tên shipper trong danh sách đơn, "1,8 km · 6′", "dự kiến 14:50" | Danh sách đơn không kèm giao hàng; `/orders/{id}/route` chỉ trả các điểm vị trí, không tính km/ETA |
| 29 | "Liên hệ shop" | Không có SĐT công khai của gian hàng |
| 45 | "Đã giao 7 đơn", "COD đang giữ" | `GET /shipper/shift` chỉ trả `unpickedTrips`, `activeTrips` |
| 44, 55 | Khu phụ trách của shipper | Shipper không đọc được khu của mình qua API |
| 35, 55 | "Giao diện", "Hướng dẫn giao hàng" | Không cần backend nhưng app chưa có, bỏ để không phải làm thêm |

**Backend có, app đã làm (đợt 3):**

| Màn | Tính năng | API |
|---|---|---|
| 01, 05 | Khách xem hàng: "Xem hàng trước" ở màn đăng nhập; Trang chủ, Danh mục, tìm kiếm, sản phẩm, gian hàng, đánh giá không cần tài khoản; giỏ, thông báo, mua, tìm bằng ảnh, tab Đơn hàng / Tài khoản chuyển sang đăng nhập | Gateway `public-get-paths` (chỉ GET; tìm bằng ảnh là POST nên cần đăng nhập) |
| 06 | Dành cho bạn (ẩn khi rỗng / lỗi) | `/api/ai/recommendations/for-you` |
| 09 | Gợi ý tên sản phẩm khi gõ | `/api/ai/search/suggestions` |
| 13, 14 | Tìm bằng ảnh (chụp / thư viện) | `POST /api/ai/search/image` |
| 16 | Khối đánh giá (điểm, phân bố, 2 nhận xét) + màn tất cả đánh giá lọc theo sao | `/api/reviews/products/{id}`, `/summary` |
| 17 | Trang gian hàng: bìa, logo, điểm, tỉnh/thành, số sản phẩm, thời gian trên VMarket; tab Sản phẩm / Đánh giá / Giới thiệu | `/api/shops/{id}`, `/api/products?shopId=`, `/api/reviews/shops/{id}` |
| 28, 33 | Viết đánh giá (1–5 sao, nhận xét, ≤5 ảnh), "Đã đánh giá" theo từng sản phẩm | `POST /api/reviews`, `/api/reviews/media`, `/api/reviews/me?orderId=` |
| 28, 34 | Trả hàng (chọn món + số lượng, 4 lý do + Khác, ≤5 ảnh), trạng thái yêu cầu, khiếu nại khi bị từ chối | `POST /api/orders/{id}/returns`, `/returns/evidence`, `/returns/{id}/dispute` |
| 28 | "Đã nhận hàng" (DELIVERED → COMPLETED) | `POST /api/orders/{id}/complete` |
| 36 | Đổi ảnh đại diện | `POST /api/users/me/avatar` rồi `PUT /api/users/me` |
| 42, 43 | Trợ lý VMarket: thẻ sản phẩm + thêm giỏ, nút hành động (huỷ đơn có xác nhận), 👍/👎, gợi ý hỏi tiếp, lịch sử hội thoại; bỏ qua `open_tickets` | `/api/ai/chat/messages`, `/conversations`, `/messages/{id}/feedback` |
| 55 | Đổi mật khẩu cho shipper | `PUT /api/users/me/password` |

Ảnh dùng `expo-image-picker` (thêm vào `package.json` + plugin quyền trong `app.json`): **phải build lại APK**
vì là module native.

**Đợt 4 (đổi nghiệp vụ, có sửa backend `delivery-service`):**

| Màn | Thay đổi | API |
|---|---|---|
| 46, 47 | Shipper nhận hoặc từ chối đơn thay vì bị gán thẳng. Hệ thống vẫn chọn shipper trong ca, cùng khu, ít việc nhất nhưng chỉ gửi **lời mời**; đơn nằm ở mục "Chờ bạn nhận" với đếm ngược. Nhận thì thành chuyến (mới được lấy hàng); từ chối hoặc quá 5 phút thì mời shipper kế tiếp, không mời lại người đã từ chối; hết người thì báo admin như cũ. Người mua chỉ thấy shipper sau khi nhận. Web shipper có cùng nút | `POST /api/delivery/shipper/assignments/{id}/accept`, `/decline`; `scope=active` trả thêm `accepted`, `offerExpiresAt` |
| 54 | Lọc lịch sử: Tất cả · Đã giao · Chờ shop nhận lại · Đã hoàn về shop | `GET /api/delivery/shipper/assignments?scope=finished&status=DELIVERED\|RETURN_DROPPED_OFF\|RETURNED` |

**Đợt 2:** cài đặt thông báo (email theo nhóm), checklist mật khẩu (đổi mật khẩu, đăng ký, đặt lại),
bỏ dòng đổi email, bỏ "tối ưu pin" trong hướng dẫn shipper.

## 1. Kết luận nhanh

App hiện **đúng nghiệp vụ nhưng chưa ra dáng một app thương mại**. Logic (giỏ, VNPay, COD, GPS,
ca làm việc, giao lại) làm kỹ; còn phần nhìn được dựng từ đúng ba khối: *header xanh 120px → thẻ
viền tiêu đề + chữ → nút to full-width*, lặp lại trên mọi màn. Kết quả: không có icon, không có ảnh
trong giỏ/đơn, sản phẩm xếp một cột, mọi thao tác là nút chữ cao 48px, không có nút quay lại.

**Điểm sức khoẻ thiết kế: 21/40 (Acceptable – cần cải thiện đáng kể).**

| # | Heuristic | Điểm | Vấn đề chính |
|---|---|---|---|
| 1 | Hiển thị trạng thái | 3 | Loading/lỗi/đã thêm giỏ đều có; thiếu badge số lượng giỏ & chưa đọc, đơn shipper không tự làm mới |
| 2 | Khớp thế giới thực | 3 | Ngôn ngữ tự nhiên, đúng nghiệp vụ; nhãn "Đơn 1 / Xem đơn 2" thay vì mã/tên shop |
| 3 | Kiểm soát & tự do | 1 | **Không có nút Back trên header**; thoát màn phụ thuộc nút "Quay lại" cuối trang hoặc nút Back hệ thống |
| 4 | Nhất quán & chuẩn | 2 | Bottom nav khác hẳn chuẩn Material (không icon, ô bo nền); "Đơn hàng của tôi" nằm ở tab Giỏ; header dùng chung cho cả màn đăng nhập |
| 5 | Phòng lỗi | 3 | Xác nhận huỷ đơn, kết thúc ca, kiểm tra giá trước đặt; **xoá khỏi giỏ không hỏi lại** |
| 6 | Nhận diện thay vì nhớ | 2 | Giỏ & đơn không có ảnh sản phẩm; bộ đếm số lượng không hiện con số giữa − và + |
| 7 | Linh hoạt & hiệu quả | 1 | Không lọc đơn theo trạng thái, không danh mục, không gợi ý từ khoá, không "Mua ngay" |
| 8 | Thẩm mỹ & tối giản | 1 | Header 120px chiếm ~15% màn; mỗi sản phẩm 1 thẻ cao ~330px kèm nút; mọi thứ cùng trọng lượng |
| 9 | Phục hồi lỗi | 3 | Lỗi tiếng Việt rõ, có "Thử lại", map mã lỗi huỷ đơn sang câu dễ hiểu |
| 10 | Trợ giúp | 2 | Hướng dẫn GPS chạy nền tốt; không có trợ lý/FAQ (chatbot bị lược) |

**Tải nhận thức:** trượt 4/8 mục (trọng tâm đơn, phân cấp thị giác, ≤4 lựa chọn, nhớ ngữ cảnh) → cao.

---

## 2. Vấn đề ưu tiên

### P1 – Phải sửa trước khi demo

> Đánh dấu **(#72)**: PR #72 (chưa merge) đã có bản sửa logic; re-design chỉ còn phần trình bày.

1. **Không có điều hướng ngược và ngữ cảnh màn.** `MobileHeader` (`mobile/src/components/ui.jsx:17`)
   luôn là logo + "MUA SẮM" + tiêu đề, không có Back, không có action. 15 màn chi tiết phải tự đặt
   nút "Quay lại / Về trang chủ" ở cuối trang (thường nằm dưới màn hình đầu tiên).
   → Thay bằng **Top App Bar** 56dp: Back · tiêu đề · 1–2 icon action (giỏ, chuông có badge).
2. **Bố cục "thẻ + nút chữ" ở mọi nơi, không có phân cấp.** Trang chủ: ô tìm kiếm, nút "Thông báo"
   to ngang ô tìm kiếm, thẻ "Khám phá Đà Nẵng" chỉ là chữ, rồi danh sách 1 cột. `ProductCard`
   (`mobile/src/buyer/ProductCard.jsx`) ảnh 180px + tên + giá + nút "Xem sản phẩm" full-width →
   màn 360×780 chỉ thấy **~1,5 sản phẩm**. → Lưới 2 cột, cả ô là vùng chạm, bỏ nút.
3. **Thao tác chính không nằm trong vùng ngón cái.** "Thêm vào giỏ" ở giữa trang chi tiết, "Đặt
   hàng" ở cuối giỏ sau địa chỉ + phương thức thanh toán; shipper phải cuộn mới thấy nút bước kế.
   → **Thanh hành động dính đáy** (sticky bottom bar) cho Chi tiết SP, Giỏ, Thanh toán, Chi tiết chuyến.
4. **Bottom nav lỗi chữ & không theo chuẩn** (bug 1b): chiều cao cố định 44, không `numberOfLines`,
   không icon → "Vị trí" bị cắt còn "Vị" trên MIUI. → Navigation bar Material: icon 24 + nhãn 12sp,
   cao 64dp + inset, chỉ báo dạng "pill" sau icon. **(#72)** đã sửa cắt chữ bằng co chữ; vẫn thiếu icon.
5. **Giỏ hàng & đơn hàng không có ảnh, bộ đếm không hiện số.** `CartLine` (`CartScreen.jsx:46`) là
   một dòng chữ + ba nút − / + / Xoá ngang nhau; xoá không xác nhận. → Hàng sản phẩm có ảnh 64px,
   stepper `[−] 2 [+]`, xoá bằng icon thùng rác + snackbar "Hoàn tác".

### P2 – Nên sửa

6. **IA người mua lệch:** "Đơn hàng của tôi" là nút ở cuối tab Giỏ và trong Tài khoản; Thông báo là
   nút to ở Trang chủ. → Tab: *Trang chủ · Danh mục · Đơn hàng · Tài khoản*; Giỏ + Chuông lên header.
7. **Đơn hàng không lọc theo trạng thái** (bug 4) **(#72)**. → Tab ngang cuộn: Tất cả · Chờ thanh toán · Chờ
   xác nhận · Đang giao · Đã giao · Đã huỷ.
8. **Shipper:** danh sách chuyến thiếu **tiền COD và số lần thất bại** (SRS FR-SHIP-03 yêu cầu hiển
   thị ngay ở danh sách), nút Thông báo to giữa màn, Đăng xuất lẫn trong tab Vị trí (bug 1, 9, 10, 12)
   **(#72)**.
9. **Theo dõi đơn:** trạng thái là chữ trong thẻ, hành trình là các dòng `ngày · trạng thái · lý do`.
   → Timeline dọc có mốc, bản đồ lên đầu.
10. **Chữ hệ thống thay vì Plus Jakarta Sans** của web → trái NFR-USA-01 (nhất quán 3 sản phẩm).

### P3 – Đánh bóng

11. Giá đang màu xanh primary-700, trùng màu link/nút → khó tách "giá" khỏi "hành động".
12. Danh sách dùng `ScrollView` + `map` (Home, Search, Orders) → đổi `FlatList` để cuộn mượt khi
    nhiều sản phẩm và có skeleton khi tải.
13. Màn đăng nhập dùng chung header "VMarket · MUA SẮM" như trong app → nên có màn chào riêng.

---

## 3. Đối chiếu SRS (mobile)

✅ đã có · ⚠️ có nhưng thiếu/khác SRS · ❌ chưa có. Cột "Phương án" là đề xuất UI; những mục nhóm đã
chủ động lược bỏ (review PR 68) được đánh dấu **[lược bỏ]**, cần nhóm quyết định giữ hay làm lại.

| Yêu cầu | Ưu tiên SRS | Hiện trạng | Phương án UI |
|---|---|---|---|
| Guest duyệt/tìm/xem SP trên mobile (§2.3, UC-03/04) | Cao | ❌ chưa đăng nhập chỉ thấy màn Login | Mở nhóm `(buyer)` cho khách; chỉ chặn đăng nhập khi Thêm giỏ / Đặt hàng / Tài khoản (bottom sheet "Đăng nhập để tiếp tục") |
| FR-AUTH-01/02/04 Đăng ký, đăng nhập, quên MK | Cao | ✅ | Màn chào riêng, form gọn, OTP 6 ô |
| FR-AUTH-03 Google | TB | ❌ [lược bỏ] | Giữ lược bỏ |
| FR-USER-01 Hồ sơ (có ảnh đại diện) | Cao | ⚠️ thiếu ảnh đại diện [lược bỏ] | Avatar chữ cái đầu; đổi ảnh khi có `expo-image-picker` |
| FR-USER-02/03 Sổ địa chỉ, đổi MK | Cao | ✅ | Danh sách dạng row + radio chọn, swipe/menu "Sửa · Đặt mặc định · Xoá" |
| FR-PROD-05 Duyệt theo **danh mục**, lọc giá/đánh giá/shop | Cao | ⚠️ chỉ lọc giá + sort; `listCategories` có sẵn nhưng không dùng | Tab **Danh mục** + chip danh mục ở Trang chủ; bottom sheet lọc (giá, đánh giá, sắp xếp) |
| FR-PROD-06 Chi tiết SP (ảnh, biến thể, tồn, đánh giá, shop, tương tự) | Cao | ⚠️ 1 ảnh, tương tự là thẻ chữ | Carousel ảnh, chip biến thể, hàng shop, khối đánh giá, băng "Sản phẩm tương tự" cuộn ngang |
| FR-SHOP-03 Trang gian hàng công khai | Cao | ❌ (`getShop` chỉ để lấy tên) | Màn `shop/[id]`: bìa, logo, điểm, lưới sản phẩm |
| FR-CART-01/02/03 Giỏ nhóm theo shop, kiểm tra giá | Cao | ✅ | Giữ logic, đổi layout (mục 5.4) |
| FR-ORD-01/03 Đặt hàng tách đơn, theo dõi/huỷ | Cao | ✅ | Giữ logic; lọc theo trạng thái, timeline |
| FR-ORD-06 Trả hàng / hoàn tiền (UC-22) | Cao | ❌ [lược bỏ] | Nút "Yêu cầu trả hàng" ở đơn Đã giao ≤7 ngày (API `/api/orders/{id}/returns` web đã dùng) |
| FR-PAY-01..04 VNPay/COD, thanh toán lại | Cao | ✅ (#76 mở: ẩn VNPay khi tắt, giữ giỏ khi huỷ) | Giữ WebView; ẩn lựa chọn VNPay khi `vnpayEnabled=false`; màn kết quả có biểu tượng trạng thái, nút "Về giỏ hàng" khi huỷ |
| FR-SHIP-03 Danh sách chuyến (COD, lần thất bại) | Cao | ⚠️ trên `dev`; ✅ trong #72 (chưa merge) | Giữ dữ liệu của #72, trình bày theo thẻ chuyến "Tuyến giao" (mục 6.2) |
| FR-SHIP-04/06/09 GPS, giao lại, ca | Cao/TB | ✅ | Giữ; ca thành thanh trạng thái gọn, GPS thành chip trên app bar |
| FR-SHIP-05 / UC-24 Bản đồ realtime | Cao | ✅ | Bản đồ đầu màn + bottom sheet thông tin |
| FR-SHIP-08 Miễn phí vận chuyển | TB | ✅ | Hiển thị dạng dòng "Phí giao · Miễn phí" màu success, không lặp ở mọi câu |
| FR-REV-01 Viết đánh giá | Cao | ❌ [lược bỏ] | Nút "Đánh giá" ở đơn Hoàn thành; màn sao + bình luận (ảnh để sau) |
| FR-NOTI-01 Trung tâm thông báo | Cao | ✅ | Chuông + badge (`GET /api/notifications/unread-count` đã có) |
| FR-NOTI-03 / §5.1 **Thông báo đẩy** | TB (nhưng §5.1 ghi rõ cho mobile) | ❌ trên `dev`; ⚠️ #72 có thông báo hệ thống **cục bộ** (chỉ khi app còn chạy) | Backend **đã có** FCM + `POST /api/notifications/devices`; bước còn lại: lấy device token bằng `expo-notifications`, đăng ký token khi đăng nhập, xoá khi đăng xuất |
| FR-SRCH-01..03 Tìm kiếm AI (không dấu, chịu lỗi, gợi ý) | Cao/TB | ⚠️ không dấu ✅ nhờ #74; chịu lỗi chính tả, từ đồng nghĩa, gợi ý vẫn chưa (app không gọi `/api/ai/search`) | Gọi `/api/ai/search`, lùi về `/api/products` sau 2,5 s khi lỗi/503 (giống web #73); gợi ý `/api/ai/search/suggestions` khi gõ |
| FR-SRCH-05 / UC-21 Tìm bằng ảnh (camera) — §5.1 nêu đích danh | Cao | ❌ trên `dev`; ✅ trong #72 (`ImageSearchScreen`, `expo-image-picker`) | Icon camera trong ô tìm kiếm mở màn của #72; khi không có kết quả: gợi ý bộ lọc / chụp ảnh khác như web (commit `9313a45`) |
| FR-REC-01/02 "Dành cho bạn", tương tự | Cao | ⚠️ Trang chủ dùng "bán chạy" | Khối "Dành cho bạn" `/api/ai/recommendations/for-you`, fallback bán chạy |
| FR-BOT-01..04 Trợ lý AI (UC-09) | Cao/TB | ❌ trên `dev`; ✅ bản cơ bản trong #72 (`AssistantScreen`); backend #75 đã merge thêm `actions`, `suggestions`, thẻ SP, phiếu hỗ trợ, 👍/👎 | Nút trợ lý ở Trang chủ/Chi tiết đơn → màn chat hiển thị đủ khối của #75 (mục 5.12) |
| NFR-USA-01 Nhất quán 3 sản phẩm | — | ⚠️ khác font web | Dùng Plus Jakarta Sans (`@expo-google-fonts/plus-jakarta-sans`) |
| NFR-USA-03 ≥360px, ≤3 chạm từ trang chủ | — | ⚠️ "Đơn hàng" cần 2 chạm qua Giỏ/Tài khoản; nhãn bị cắt | Tab Đơn hàng: 1 chạm; kiểm tra font scale 1.3 |

---

## 4. Định hướng thị giác (trọng tâm)

### 4.1 Tinh thần

**"Chợ gần nhà, gọn như ví."** VMarket là sàn địa phương Đà Nẵng: đặc sản, hải sản, đồ dùng mỗi ngày.
App phải cho cảm giác **tươi, sáng, đáng tin, đọc nhanh dưới nắng** — không phô trương, không giả
"chợ online rẻ tiền" (banner chớp, đỏ rực). Mode thiết kế: *Operate* — người dùng đến để mua/giao;
cấu trúc theo chuẩn Material 3, cá tính nằm ở 4 thứ: **chữ, bảng màu, mật độ, một dấu ấn riêng**.

**Dấu ấn riêng — "Tuyến giao":** một đường kẻ dọc nối các điểm *Gian hàng → Shipper → Nhà bạn*, chấm
tròn đặc = đã qua, chấm viền = sắp tới, đoạn đang đi là nét liền primary, đoạn chưa tới là nét đứt.
Dùng **ở đúng 3 nơi**: timeline Chi tiết đơn, màn Theo dõi giao hàng, thẻ chuyến của Shipper (các
điểm lấy hàng → điểm giao). Nó biến nghiệp vụ "lấy hàng từng shop, giao trong khu" thành hình ảnh
nhận ra ngay, và là chi tiết duy nhất "mang thương hiệu" ngoài màu.

### 4.2 Bảng màu (giữ token Figma, đổi cách dùng)

| Vai trò | Sáng | Tối | Dùng cho |
|---|---|---|---|
| `primary` | `#0670CE` | `#3B8FE0` | Nút chính, tab đang chọn, link, tuyến giao |
| `primaryContainer` | `#E9F5FF` | `#0F2A47` | Chip đang chọn, nền pill tab, nền icon |
| `brandGradient` | `#04427F → #1073CA` (160°) | `#0A2E57 → #0A4F92` | **Chỉ** khối đầu Trang chủ (giống web `--gradient-primary`) |
| `price` (mới) | `#C2410C` | `#FB923C` | **Giá tiền** — tách khỏi màu hành động (5,2:1 trên trắng) |
| `accent` | `#F97316` | `#F97316` | Nền logo, badge giảm giá/"Bán chạy" — không dùng cho chữ nhỏ |
| `surface` / `background` | `#FFFFFF` / `#F4F6F9` | `#131C2B` / `#0B1220` | Nền thẻ / nền màn (nền hơi xanh-xám thay `#F9FAFB` để thẻ trắng nổi) |
| `surfaceVariant` | `#EEF2F7` | `#1C2738` | Nền ô tìm kiếm, stepper, skeleton |
| `outline` / `outlineVariant` | `#CBD5E1` / `#E5E7EB` | `#475569` / `#334155` | Viền input / đường chia |
| `success` · `warning` · `danger` | giữ nguyên token hiện có | | Chỉ khi mang nghĩa trạng thái |

Quy tắc: **một màn tối đa một vùng màu đậm** (khối gradient Trang chủ, hoặc thanh hành động). App
bar các màn còn lại **nền surface trắng**, chữ đậm — bỏ dải xanh 120px lặp lại khiến màn nặng và
trùng màu với nút. Status bar đổi `dark` trên app bar trắng, `light` trên khối gradient.

### 4.3 Chữ

Font **Plus Jakarta Sans** (đúng như web, có bộ ký tự tiếng Việt) qua `@expo-google-fonts/plus-jakarta-sans`
+ `expo-font`. Thang chữ theo vai trò Material, đơn vị theo font scale hệ thống (không khoá cỡ):

| Token | Cỡ/dòng | Đậm | Dùng cho |
|---|---|---|---|
| `headline` | 24/32 | 700 | Tên SP ở chi tiết, tổng tiền màn kết quả |
| `titleLarge` | 20/28 | 700 | Tiêu đề app bar màn gốc (tab) |
| `titleMedium` | 16/24 | 600 | Tiêu đề app bar màn con, tên shop, tiêu đề nhóm |
| `bodyLarge` | 16/24 | 400 | Nội dung chính, input |
| `bodyMedium` | 14/20 | 400 | Mô tả, địa chỉ |
| `labelLarge` | 14/20 | 600 | Nút, tab, chip |
| `labelSmall` | 12/16 | 600 | Nhãn bottom nav, badge, meta |
| `price` | 16/24 · 20/28 (chi tiết) | 700 | Giá, `fontVariant: ['tabular-nums']` |

Bỏ kiểu "Card title 14px đậm" cho mọi tiêu đề: tiêu đề nhóm là **chữ đứng ngoài thẻ** (titleMedium),
không đóng khung.

### 4.4 Lưới, khoảng cách, hình khối

- Lưới 4dp. Lề màn **16dp** (thay 20 — cho lưới 2 cột ở 360px: ô 158dp, khe 12dp).
- Nhóm liên quan cách 8dp, giữa các nhóm 24dp, trên tiêu đề nhóm 24 / dưới 12.
- Bo góc: 12 cho thẻ & ảnh, 999 cho chip/nút pill nhỏ, 16 cho bottom sheet (góc trên), nút chính 12.
- Độ nổi: **tonal** — thẻ trắng trên nền `#F4F6F9`, viền `outlineVariant` 1px *hoặc* bóng
  `0 1 3 rgba(15,23,42,.06)`, không dùng cả hai; không bóng màu, không thẻ lồng thẻ.
- Vùng chạm tối thiểu 48×48dp, cách nhau ≥8dp. Nút chính 52dp trong thanh hành động.

### 4.5 Icon & ảnh

- Bộ icon nét **Lucide** (`lucide-react-native` + `react-native-svg`) hoặc Material Symbols — một bộ
  duy nhất, nét 2px, cỡ 24 (nav, app bar) / 20 (trong hàng) / 16 (meta). Không emoji, không ký tự
  "−/+" làm icon.
- Ảnh sản phẩm tỉ lệ **1:1** trong lưới, **4:3** ở carousel chi tiết, 64×64 trong giỏ/đơn; nền
  `surfaceVariant` khi chưa tải (skeleton), không viền.
- **Icon app** (launcher, một icon cho cả người mua và shipper):
  - nền `accent` chuyển #FB923C → #EA580C, trên đó là túi mua sắm trắng giống logo trong app, chữ **V** khoét lộ nền;
  - hình nằm trong vùng an toàn 66/108dp nên mask tròn hay squircle đều không cắt; có bản mono cho Android 13;
  - nguồn `mobile/assets/app-icon.svg`, các PNG `icon`, `android-icon-*` và `favicon` đều render từ file này;
  - xem mục "Icon ứng dụng" trong mockup.
- Tab bar: icon lucide là `forwardRef` (object), `BottomNav` vẽ mọi `tabBarIcon` có giá trị, không chỉ
  function (lỗi cũ: mất toàn bộ icon tab).

### 4.6 Bộ component mới (thay/ mở rộng `components/ui.jsx`)

| Component | Thay cho | Ghi chú |
|---|---|---|
| `AppBar` (`root` / `child` / `search`) | `MobileHeader` | 56dp; Back tự gọi `router.back()`; slot action; biến thể `search` cho Trang chủ |
| `NavBar` | `BottomNav` | icon + nhãn, pill 64×32 sau icon đang chọn, badge số; `numberOfLines={1}` |
| `ProductTile` | `ProductCard` | ảnh 1:1, tên 2 dòng, giá màu `price`, "Đã bán 1,2k · Hải Châu"; cả ô là nút |
| `ListRow` | `Button variant=secondary` làm menu | icon trái · tiêu đề/phụ đề · chevron/giá trị phải; nhóm trong 1 thẻ có đường chia |
| `QuantityStepper` | 2–3 `Button` | `[−] 2 [+]` 36dp trong vùng chạm 48 |
| `Chip` / `FilterChip` | `Choice` dài | Biến thể, danh mục, bộ lọc nhanh |
| `SegmentedTabs` | — | Lọc trạng thái đơn / chuyến, cuộn ngang |
| `ActionBar` (sticky) | Nút cuối trang | Tổng tiền trái + nút chính phải; tôn trọng inset đáy & bàn phím |
| `RouteTimeline` | `Lines` trong thẻ "Hành trình" | Dấu ấn "Tuyến giao" |
| `StatusPill` | `Badge` | chấm màu + chữ, không chỉ dựa vào màu |
| `BottomSheet` | Card mở/đóng (bộ lọc), `ActionSheet` shipper | Dùng chung cho lọc, chọn địa chỉ, xác nhận COD, lý do thất bại |
| `Snackbar` | `Notice` "Đã thêm vào giỏ" | Ở đáy trên ActionBar, có hành động ("Xem giỏ", "Hoàn tác") |
| `Skeleton` | `Loading` spinner giữa trang | Cho lưới SP, danh sách đơn |
| `EmptyState` | Card chữ | Minh hoạ icon lớn + 1 câu + 1 nút |

---

## 5. Layout từng màn — Người mua

Quy ước: `▢` ảnh, `●` icon, `[ ]` nút, `‹` Back; emoji trong phác thảo chỉ đánh dấu vị trí icon (bản
thật dùng bộ icon nét ở mục 4.5). Mockup trực quan: `mockup.html`.

### 5.1 Thanh điều hướng
```
 Trang chủ   Danh mục   Đơn hàng   Tài khoản
    ⌂           ▦          ▤ ²         ◯
```
Giỏ hàng & Thông báo chuyển lên app bar (icon + badge) vì cần truy cập từ mọi màn, không chỉ từ tab.
Màn con (chi tiết SP, giỏ, thanh toán…) **ẩn nav bar** để nhường chỗ cho ActionBar — bỏ `BuyerNav`
giả lập hiện nay.

### 5.2 Trang chủ
```
┌ gradient xanh ─────────────────────────┐
│ VMarket · Đà Nẵng          ● 🛒³  ● 🔔² │
│ ┌ ● Tìm đặc sản, hải sản…        ● 📷 ┐ │  ← ô tìm kiếm trắng, icon camera (UC-21)
└────────────────────────────────────────┘
 (Đặc sản) (Hải sản) (Đồ khô) (Gia dụng) →   ← chip danh mục cuộn ngang
 Dành cho bạn                    Xem tất cả
 ┌▢────┐ ┌▢────┐                            ← lưới 2 cột ProductTile
 │Chả bò│ │Mực một│
 │85.000đ│ │320.000đ│
 Gian hàng gần bạn  → băng logo shop cuộn ngang (FR-SHOP-03)
 Bán chạy ở Hải Châu → lưới tiếp, cuộn vô hạn
```
Bỏ: nút "Thông báo" to, thẻ "Khám phá Đà Nẵng" chỉ có chữ, câu "Đặc sản · Hải sản · Đồ dùng".

### 5.3 Tìm kiếm & kết quả
- App bar biến thể search, focus sẵn; khi gõ hiện **gợi ý** (FR-SRCH-03) + lịch sử tìm gần đây.
- Kết quả: hàng chip `Sắp xếp ▾` `Giá ▾` `Đánh giá 4★+` `Bộ lọc ●` → bottom sheet; số kết quả
  "128 sản phẩm"; lưới 2 cột; cuộn vô hạn thay nút "Tải thêm".
- Không kết quả: icon kính lúp, "Không tìm thấy 'mực rim'", gợi ý bỏ bộ lọc / thử tìm bằng ảnh.

### 5.4 Chi tiết sản phẩm
```
‹                                 ● 🛒³  ● ⋯
▢▢▢▢ carousel 4:3 ▢▢▢▢          • • ○ ○
Chả bò Đà Nẵng gói 500g                     headline
85.000đ   ★ 4,8 (126) · Đã bán 1,2k        price + meta
Phân loại   (500g) (1kg)  (Cay)             chip
──────────────
● Gian hàng Bà Hường · Hải Châu    [Xem shop]
──────────────
Mô tả  (3 dòng, "Xem thêm")
Đánh giá ★4,8  → 2 đánh giá đầu
Sản phẩm tương tự  → băng cuộn ngang
┌ sticky ─────────────────────────────────┐
│ [− 1 +]        [ Thêm vào giỏ ]  [Mua ngay]│
└──────────────────────────────────────────┘
```
"Mua ngay" = thêm giỏ rồi mở Giỏ với đúng dòng đó — không cần API mới. Thêm thành công → Snackbar
"Đã thêm vào giỏ · Xem giỏ", icon giỏ trên app bar nảy nhẹ và tăng badge.

### 5.5 Giỏ hàng (màn con, mở từ icon giỏ)
```
‹ Giỏ hàng (5)
┌ ● Bà Hường · Hải Châu ───────────────┐
│ ▢ Chả bò 500g                  🗑    │
│   Phân loại: Cay                       │
│   85.000đ                 [− 2 +]      │
│ ▢ Nem chua                              │
│ ...                                     │
│ Tạm tính 255.000đ · Phí giao Miễn phí   │
└──────────────────────────────────────────┘
┌ ● Hải sản Mỹ An ... ┐
┌ sticky: Tổng 2 đơn  610.000đ  [Đặt hàng] ┐
```
Địa chỉ + phương thức thanh toán **chuyển sang màn Thanh toán** (đúng thứ tự tư duy: chọn món →
xác nhận giao/trả). Cảnh báo "Giá đã thay đổi" hiện ngay trên dòng sản phẩm bị ảnh hưởng (viền
warning + giá cũ gạch), không gom cuối trang.

### 5.6 Thanh toán (Checkout)
```
‹ Xác nhận đặt hàng
Giao đến                                  [Đổi]
● Nguyễn Văn A · 0905 xxx xxx
  12 Lê Duẩn, Hải Châu 1, Đà Nẵng
Phương thức thanh toán
 (●) VNPay — thanh toán từng đơn
 ( ) Tiền mặt khi nhận hàng (COD)
2 đơn riêng theo gian hàng
 Bà Hường ............ 255.000đ
 Hải sản Mỹ An ....... 355.000đ
 Phí giao ............ Miễn phí
┌ sticky: Tổng 610.000đ   [Đặt 2 đơn · VNPay] ┐
```
"Đổi" mở bottom sheet chọn địa chỉ (radio) + "Thêm địa chỉ mới" — không rời màn. Khi VNPay đang tắt
(chỉ khi PR #76 được merge: `GET /api/payments/methods` → `vnpayEnabled=false`) chỉ hiện COD, chọn sẵn, kèm dòng
phụ "VNPay tạm ngưng" để người mua không tưởng thiếu tính năng.

### 5.7 Thanh toán VNPay & kết quả
Giữ WebView. Màn kết quả: icon tròn lớn (✓ success / ⏱ chờ / ✕ thất bại), số tiền headline, mã đơn,
hàng đợi "Đơn 2/2 · Hải sản Mỹ An chưa thanh toán [Thanh toán]". Đặt COD thành công dùng cùng layout.

### 5.8 Đơn hàng (tab)
SegmentedTabs trạng thái (có số đếm). Mỗi đơn: header `● Tên shop ··· StatusPill`, 1 dòng sản phẩm
có ảnh 64 + "và 2 sản phẩm khác", dòng tổng, **một nút theo trạng thái** căn phải: *Thanh toán*
(chờ TT) · *Theo dõi* (đang giao) · *Đánh giá* / *Trả hàng* (đã giao) · *Mua lại* (đã huỷ).

### 5.9 Chi tiết đơn + Theo dõi giao hàng
- Đầu màn: **RouteTimeline** ngang 4 mốc (Đã đặt → Shop xác nhận → Đang giao → Đã nhận).
- Bản đồ vẽ đường shipper đã đi từ `/orders/{id}/route` (các điểm vị trí). Không ghi km/ETA vì backend
  không tính; tuyến bám đường OSRM của #72 là phần riêng, chưa có trên `dev`. Hành trình gộp các dòng trạng thái trùng (như web #73).
- Khi có chuyến đang chạy: bản đồ chiếm ~45% chiều cao ở đầu màn Theo dõi; bên dưới là bottom
  sheet kéo được: shipper (avatar chữ, tên, `[● Gọi]`), "Cập nhật 14:32 · Trực tiếp", timeline dọc
  hành trình (dấu ấn Tuyến giao), lý do công khai nếu giao thất bại.
- Hành động huỷ đơn: nút text màu danger ở cuối, vẫn hỏi xác nhận như hiện tại.

### 5.10 Tài khoản
Khối đầu: avatar chữ cái + tên + email. Sau đó các **nhóm ListRow** trong thẻ:
*Đơn mua* (4 icon trạng thái nhanh: Chờ TT · Chờ xác nhận · Đang giao · Đã giao) · *Hồ sơ · Sổ địa
chỉ · Đổi mật khẩu* · *Cài đặt thông báo · Trợ lý* · *Đăng xuất* (text danger). Không có mục giao diện
(app theo chế độ sáng/tối của máy) và không có phiếu hỗ trợ.
Khách chưa đăng nhập: thẻ "Đăng nhập để theo dõi đơn" + 2 nút.

### 5.11 Đăng nhập / Đăng ký
Màn chào riêng: khối gradient 40% trên có logo túi + "Mua gần, chọn đúng.", form trắng bo 24 trồi
lên đè mép gradient. Nút "Tiếp tục xem hàng" cho khách. OTP dạng 6 ô.


### 5.12 Trợ lý VMarket (mới, theo API #75)
```
‹ Trợ lý VMarket                         ⋯
        ┌──────────────────────────┐
        │ Đơn #A1B2 của tôi tới đâu?│   ← bong bóng người dùng, nền primary
        └──────────────────────────┘
┌────────────────────────────────────┐
│ Đơn #A1B2 đang giao, shipper Trần   │   ← bong bóng trợ lý, nền surface
│ Hải đã lấy hàng lúc 14:05.          │
│ [Theo dõi giao hàng] [Xem đơn]      │   ← `actions` = nút tonal nhỏ
└────────────────────────────────────┘
 ▢ Chả bò 500g 85.000đ [+ Giỏ] →          ← thẻ SP cuộn ngang (khi hỏi tìm hàng)
 👍 👎                                     ← đánh giá câu trả lời
 (Phí ship bao nhiêu?) (Huỷ đơn thế nào?)  ← `suggestions` dạng chip
┌ ô nhập ─────────────────────── [Gửi] ┐   ← dính đáy, trên bàn phím
```
Hành động nhạy cảm (huỷ đơn) luôn qua hộp xác nhận như ở Chi tiết đơn. Khách chưa đăng nhập: chip
"Đăng nhập để tra cứu đơn". Lối vào: icon trợ lý trên app bar Trang chủ và nút "Hỏi trợ lý" ở Chi tiết đơn
— không dùng nút nổi che thẻ sản phẩm. Mobile **không hiển thị phiếu hỗ trợ**: bỏ qua action
`open_tickets`. Lưu ý: khi người dùng đã đăng nhập hỏi chuyển người hỗ trợ, backend vẫn tự mở phiếu và
câu trả lời có nhắc số phiếu; muốn bỏ hẳn phải sửa `chatbot-service`.

---

## 6. Layout — Shipper (dùng ngoài trời, một tay, nắng gắt)

Ưu tiên: **chữ to hơn 1 bậc, tương phản cao, nút chính ở đáy, ít chữ giải thích**.

### 6.1 Điều hướng
`Đơn giao · Lịch sử · Tài khoản` (đúng đề xuất bug 9). App bar: tiêu đề + **chip GPS** (● Đang chia
sẻ / ● Mất GPS 2 phút — chạm để mở hướng dẫn) + chuông có badge (bug 10). Hướng dẫn chạy nền & quyền
vị trí chuyển vào *Tài khoản › Vị trí & chạy nền*.

### 6.2 Đơn giao
```
┌ Ca làm việc ─────────────────────────────┐
│ ● Đang trong ca từ 07:30 · 3 đơn đã giao  │
│ COD đang giữ 1.250.000đ      [Kết thúc ca]│   ← tổng kết ca (bug 13)
└───────────────────────────────────────────┘
 Chờ bạn nhận · 2 đơn                         ← lời mời, đếm ngược 5 phút
┌ #M5N6 · Còn 04:12                 COD 180k ┐
│ ● Bánh khô mè Cẩm Lệ ─ ○ Ngô Thị Hoa        │
│                  [Từ chối]  [Nhận đơn]      │
└──────────────────────────────────────────────┘
 (Tất cả 6) (Chờ lấy 2) (Đang giao 3) (Giao lại 1) (Hoàn hàng 0)   ← bug 11, chỉ chuyến đã nhận
┌ #A1B2 · Đang giao                 COD 255k ┐
│ ● Bà Hường ─ ● Mỹ An ─ ◉ Nguyễn Văn A       │  ← Tuyến giao thu gọn
│   12 Lê Duẩn, Hải Châu 1                     │
│   Lần 2/3 · giao lại sau 14:30               │  ← bug 12, FR-SHIP-03
│                        [● Gọi] [Bước kế ›]   │
└──────────────────────────────────────────────┘
```
Danh sách tự làm mới 30s khi đang trong ca và khi nhận push "đơn mới" (bug 7, 8).

### 6.3 Chi tiết chuyến
- Đầu màn: RouteTimeline dọc đầy đủ; mỗi điểm lấy hàng là một mốc có nút `[Gọi] [Chỉ đường]` và danh
  sách món; mốc cuối là người nhận.
- Khối "Cần thu COD 255.000đ" nổi bật (headline, nền warningContainer) khi COD.
- **ActionBar dính đáy** chỉ chứa **một** hành động của bước hiện tại: *Đã lấy hàng ở shop này* →
  *Bắt đầu giao* → *Giao thành công* (+ nút phụ *Giao thất bại*). Xác nhận COD và lý do thất bại
  dùng BottomSheet chung (thay `ActionSheet` riêng).

### 6.4 Lịch sử
Chip lọc trạng thái kết thúc (Tất cả · Đã giao · Chờ shop nhận lại · Đã hoàn về shop), lọc ở server. Nhóm theo ngày ("Hôm nay · 5 đơn · COD 1.250.000đ"), mỗi hàng: mã, khu, StatusPill, giờ.

---

## 7. Trạng thái, chế độ tối, khả năng truy cập

- Mỗi danh sách có 4 trạng thái thiết kế sẵn: skeleton · rỗng (icon + câu + nút) · lỗi (câu nguyên
  nhân + "Thử lại") · có dữ liệu. Không dùng spinner giữa trang trắng.
- Chế độ tối: giữ bộ `darkColors`; gradient trang chủ dùng biến thể tối; ảnh sản phẩm không đảo màu.
  Thêm tuỳ chọn Sáng/Tối/Hệ thống trong Tài khoản.
- Font scale 1.3: nav bar, chip, ActionBar không được cắt chữ (kiểm `numberOfLines` + `minHeight`).
- Icon-only button luôn có `accessibilityLabel` ("Giỏ hàng, 3 sản phẩm"). StatusPill có chữ, không
  chỉ màu. Tương phản chữ ≥4,5:1 (đã kiểm `price` 5,2:1, `muted #4B5563` trên `#F4F6F9` 7:1).
- Chuyển cảnh: shared-axis ngang cho push màn, fade cho đổi tab; tôn trọng "Tắt hiệu ứng" của hệ thống.
  Khoảnh khắc chuyển động duy nhất có chủ đích: chấm shipper trượt dọc Tuyến giao khi trạng thái đổi.

---

## 8. Lộ trình thực hiện (đề xuất, cập nhật 09/12)

| GĐ | Nội dung | File chính | Phụ thuộc | Ước lượng |
|---|---|---|---|---|
| 0. Hợp nhất nền | Merge #76 (giỏ/checkout, VNPay bật/tắt). Mở lại hoặc tạo PR mới từ `PBL6-72-mobile-fixes`: sửa tổng kết ca bị về 0 khi kết thúc ca, đổi OSRM mặc định (tự host hoặc tắt), rebase lên `dev`, merge | `mobile/src/**` (#72), `delivery-service` (`shiftView`), `CartScreen`, `CheckoutScreen` (#76) | Review/merge của nhóm; tác giả #72 | 1–2 ngày |
| 1. Nền tảng | Token mới (`price`, `surfaceVariant`, `outline`), font Plus Jakarta, bộ icon, `AppBar` (thay chuông/giỏ tạm của #72), `NavBar` (thay bản co chữ của #72), `ListRow`, `Chip`, `QuantityStepper`, `ActionBar`, `Snackbar`, `Skeleton`, `BottomSheet` | `theme/index.js`, `components/ui.jsx` (tách thư mục `components/`) | `npx expo install expo-font @expo-google-fonts/plus-jakarta-sans react-native-svg lucide-react-native` → **build lại APK** (gộp chung lần build với `expo-notifications`/`expo-image-picker` của #72) | 2–3 ngày |
| 2. Luồng mua | Trang chủ (danh mục, camera vào màn tìm ảnh của #72), Tìm kiếm (AI + gợi ý, lùi về `/api/products`), Chi tiết SP, Giỏ, Checkout (ẩn VNPay khi tắt); đổi IA tab | `app/(buyer)/(tabs)/_layout.jsx`, `buyer/*Screen.jsx`, `ProductCard` → `ProductTile` | Không cần API mới | 3–4 ngày |
| 3. Đơn, theo dõi, trợ lý | Đơn hàng (giữ bộ lọc của #72, đổi trình bày), Chi tiết đơn, Theo dõi (`RouteTimeline` + tuyến OSRM), Trợ lý theo API #75 (actions, suggestions, thẻ SP, 👍/👎), Tài khoản, Đăng nhập | `buyer/Order*`, `DeliveryScreen`, `AssistantScreen`, `AccountScreens`, `auth/*` | Bật `chatbot-service` khi test | 3–4 ngày |
| 4. Shipper (chỉ lớp trình bày) | Logic đã có trong #72 (tab Tài khoản, lọc, COD/lần thất bại, tổng kết ca, polling, thông báo): áp `AppBar` + chip GPS, thẻ "Tuyến giao", `ActionBar` một hành động, BottomSheet chung cho COD/thất bại | `app/(shipper)/(tabs)/*`, `shipper/*` | GĐ0 xong | 1–2 ngày |
| 5. Lấp SRS còn thiếu | Guest xem hàng không cần đăng nhập, Danh mục + trang gian hàng, "Dành cho bạn", **push FCM thật** (đăng ký device token); tuỳ quyết định: đánh giá, trả hàng, đổi avatar | routing gốc `app/_layout.jsx`, màn mới | `recommendation-service`; FCM cần `google-services.json` + cấu hình Firebase của nhóm | 3–5 ngày |

So với bản 08/12: tìm bằng ảnh và trợ lý chuyển khỏi GĐ5 (đã có trong #72), GĐ4 rút còn phần trình
bày, thêm GĐ0 để tránh viết lại đúng các file mà #72/#76 đang sửa.

Mỗi giai đoạn: giữ nguyên test nghiệp vụ hiện có (`buyer.test.js`, `shipper.test.js`, và
`mobileFixes.test.js` của #72 — các test này dựa trên nhãn nút, đổi nhãn phải cập nhật test), chạy
`npm run lint`, `npm test`, chụp màn trên máy thật ở sáng/tối và font scale 1.3.

## 9. Cần nhóm quyết định

1. **Số phận PR #72:** tác giả mở lại và sửa 2 điểm review, hay người làm re-design tiếp quản nhánh
   `PBL6-72-mobile-fixes`? Re-design nên bắt đầu sau khi #72 và #76 vào `dev`.
2. Các mục còn **[lược bỏ]** (đánh giá, trả hàng, đổi avatar) là FR mức **Cao** trong SRS: làm trong GĐ5
   hay sửa SRS cho khớp? (Tìm bằng ảnh và trợ lý đã có trong #72, không còn là câu hỏi nếu #72 được merge.)
3. Máy chủ OSRM cho tuyến bám đường: tự host trong compose, hay tắt mặc định (chỉ vẽ đường thẳng)?
4. Đổi IA tab người mua (đưa Giỏ lên header) có cần cập nhật Figma trước khi code không?
5. Thêm thư viện font/svg/icon (cộng với notifications/image-picker của #72) → build lại APK native;
   chốt một lần build trước buổi bảo vệ.
