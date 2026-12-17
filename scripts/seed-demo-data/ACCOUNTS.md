# Tài khoản demo (seed)

Danh sách tài khoản do `seed.mjs` và `seed-flows.mjs` tạo ra. **Chỉ dùng cho môi trường dev local**;
email đều thuộc miền giả `seed.vmarket.test` (riêng admin là `admin@vmarket.local`).

## Mật khẩu demo

Mọi tài khoản dùng **chung một mật khẩu demo** do bạn tự đặt trước khi seed. Repo không lưu mật khẩu này.

1. Tạo file `scripts/seed-demo-data/.env.test` (đã gitignore, không commit):

   ```
   DEMO_PASSWORD=<mật khẩu bạn chọn>
   ```

   Hoặc đặt biến môi trường `SEED_PASSWORD` khi chạy (ưu tiên hơn `.env.test`).
2. Mật khẩu phải đúng quy tắc đăng ký: 8–32 ký tự, có ít nhất 1 chữ hoa, 1 chữ số và 1 ký tự đặc biệt.
3. Admin `admin@vmarket.local` (do `DevAdminSeeder` tạo): script đăng nhập thử bằng biến môi trường
   `DEV_ADMIN_PASSWORD` (nếu có) rồi bằng mật khẩu demo. Không khớp cái nào thì script đặt lại mật khẩu
   admin về mật khẩu demo qua luồng quên mật khẩu.

Đăng nhập web tại `http://localhost:5173` (trang admin: `/admin`); app mobile dùng cùng tài khoản.

## Đổi mật khẩu demo

- **Trước khi seed:** sửa `DEMO_PASSWORD` trong `.env.test` (hoặc `SEED_PASSWORD`) rồi chạy seed.
- **Sau khi đã seed:** tài khoản đã tạo vẫn giữ mật khẩu cũ. Chạy lại seed với mật khẩu mới sẽ báo
  `... đã tồn tại với mật khẩu khác mật khẩu demo`. Chọn một trong hai:
  - Đổi từng tài khoản: đăng nhập web → `/profile/password`, hoặc gọi API
    `PUT /api/users/me/password` với `{ "currentPassword", "newPassword" }`
    (xem [OpenAPI user-service](../../docs/openapi/user-service.yaml)). Đổi xong mọi phiên đăng nhập cũ
    bị thu hồi. Nhập sai mật khẩu hiện tại 5 lần sẽ khoá tạm tài khoản 15 phút.
  - Đổi cho tất cả: xoá dữ liệu cũ (`docker compose down -v`, **mất toàn bộ dữ liệu local**), bật lại
    stack, sửa `DEMO_PASSWORD` rồi chạy lại `seed.mjs` và `seed-flows.mjs`.
- Quên mật khẩu admin: dùng "Quên mật khẩu" trên web; với `AUTH_EMAIL_PROVIDER=log`, mã đặt lại nằm trong
  `docker compose logs auth-service`.

## Danh sách tài khoản

Số lượng theo mặc định (`seed-flows.mjs --buyers=36`). Đổi `--buyers` thì danh sách buyer thay đổi theo.

| Vai trò | Email | Ghi chú |
|---|---|---|
| ADMIN | `admin@vmarket.local` |  |
| SELLER | `seller.minh-huong-fashion@seed.vmarket.test` | Shop Thời Trang Minh Hương |
| SELLER | `seller.vai-may-do@seed.vmarket.test` | Boutique Vải & May Đo |
| SELLER | `seller.dien-may-hai-chau@seed.vmarket.test` | Điện Máy Hải Châu |
| SELLER | `seller.gia-dung-thanh-khe@seed.vmarket.test` | Gia Dụng Thanh Khê |
| SELLER | `seller.bach-hoa-hoa-khanh@seed.vmarket.test` | Bách Hóa Hòa Khánh |
| SELLER | `seller.me-be-cam-le@seed.vmarket.test` | Mẹ & Bé Cẩm Lệ |
| SELLER | `seller.the-thao-son-tra@seed.vmarket.test` | Thể Thao Biển Sơn Trà |
| SELLER | `seller.nha-sach-hai-chau@seed.vmarket.test` | Nhà Sách Bạch Đằng |
| SELLER | `seller.my-pham-ngu-hanh-son@seed.vmarket.test` | Mỹ Phẩm Thiên Nhiên Non Nước |
| SELLER | `seller.noi-that-hoa-xuan@seed.vmarket.test` | Nội Thất Gỗ Hòa Xuân |
| SELLER | `seller.gom-non-nuoc@seed.vmarket.test` | Gốm Sứ & Đá Mỹ Nghệ Non Nước |
| SELLER | `seller.do-choi-lien-chieu@seed.vmarket.test` | Thế Giới Đồ Chơi Liên Chiểu |
| SELLER | `seller.dong-ho-le-duan@seed.vmarket.test` | Đồng Hồ & Phụ Kiện Lê Duẩn (shop bị đình chỉ) |
| SELLER | `seller.tranh-son-mai@seed.vmarket.test` | Tranh Sơn Mài Mân Thái (shop chờ duyệt) |
| SELLER | `seller.xe-dap-hoa-khanh@seed.vmarket.test` | Xe Đạp & Phụ Kiện Hòa Khánh (shop chờ duyệt) |
| SELLER | `seller.thoi-trang-tre-em@seed.vmarket.test` | Thời Trang Trẻ Em Bống (shop chờ duyệt) |
| SELLER | `seller.hang-hieu-gia-re@seed.vmarket.test` | Hàng Hiệu Giá Rẻ 99K (shop bị từ chối) |
| SELLER | `seller.dien-thoai-cu@seed.vmarket.test` | Điện Thoại Cũ Giá Sốc (shop bị từ chối) |
| SELLER | `seller.may-tre-cam-ne@seed.vmarket.test` | Mỹ Nghệ Mây Tre Cẩm Nê (shop bị từ chối rồi gửi lại (chờ duyệt)) |
| SHIPPER | `shipper.hai-chau@seed.vmarket.test` | khu Hải Châu |
| SHIPPER | `shipper2.hai-chau@seed.vmarket.test` | khu Hải Châu |
| SHIPPER | `shipper.thanh-khe@seed.vmarket.test` | khu Thanh Khê |
| SHIPPER | `shipper2.thanh-khe@seed.vmarket.test` | khu Thanh Khê |
| SHIPPER | `shipper.son-tra@seed.vmarket.test` | khu Sơn Trà |
| SHIPPER | `shipper2.son-tra@seed.vmarket.test` | khu Sơn Trà |
| SHIPPER | `shipper.ngu-hanh-son@seed.vmarket.test` | khu Ngũ Hành Sơn |
| SHIPPER | `shipper2.ngu-hanh-son@seed.vmarket.test` | khu Ngũ Hành Sơn |
| SHIPPER | `shipper.lien-chieu@seed.vmarket.test` | khu Liên Chiểu |
| SHIPPER | `shipper2.lien-chieu@seed.vmarket.test` | khu Liên Chiểu |
| SHIPPER | `shipper.cam-le@seed.vmarket.test` | khu Cẩm Lệ |
| SHIPPER | `shipper2.cam-le@seed.vmarket.test` | khu Cẩm Lệ |
| SHIPPER | `shipper.nghi-ca@seed.vmarket.test` | nghỉ ca |
| SHIPPER | `shipper.bi-khoa@seed.vmarket.test` | bị khoá |
| SHIPPER | `shipper.hoa-vang@seed.vmarket.test` | khu Hòa Vang, chưa kích hoạt (đơn Hòa Vang chờ phân công) |
| BUYER | `buyer01@seed.vmarket.test` | Nguyễn Thị Mai, Hải Châu |
| BUYER | `buyer02@seed.vmarket.test` | Đặng Thanh Sơn, Thanh Khê |
| BUYER | `buyer03@seed.vmarket.test` | Võ Thị Nam, Sơn Trà |
| BUYER | `buyer04@seed.vmarket.test` | Võ Đức Nga, Ngũ Hành Sơn |
| BUYER | `buyer05@seed.vmarket.test` | Phạm Hoài Vy, Liên Chiểu |
| BUYER | `buyer06@seed.vmarket.test` | Võ Thị Phúc, Cẩm Lệ |
| BUYER | `buyer07@seed.vmarket.test` | Huỳnh Thu Trang, Hòa Vang |
| BUYER | `buyer08@seed.vmarket.test` | Phan Thị Hải, Hải Châu |
| BUYER | `buyer09@seed.vmarket.test` | Lê Thị Tuấn, Thanh Khê |
| BUYER | `buyer10@seed.vmarket.test` | Nguyễn Thị Giang, Sơn Trà |
| BUYER | `buyer11@seed.vmarket.test` | Hoàng Thị Thảo, Ngũ Hành Sơn |
| BUYER | `buyer12@seed.vmarket.test` | Đặng Thị An, Liên Chiểu |
| BUYER | `buyer13@seed.vmarket.test` | Lê Thu Yến, Cẩm Lệ |
| BUYER | `buyer14@seed.vmarket.test` | Lê Hoài Giang, Hòa Vang |
| BUYER | `buyer15@seed.vmarket.test` | Phan Hoài Lan, Hải Châu |
| BUYER | `buyer16@seed.vmarket.test` | Hoàng Thị Dũng, Thanh Khê |
| BUYER | `buyer17@seed.vmarket.test` | Nguyễn Thị Phúc, Sơn Trà |
| BUYER | `buyer18@seed.vmarket.test` | Lê Văn Nga, Ngũ Hành Sơn |
| BUYER | `buyer19@seed.vmarket.test` | Võ Văn Trang, Liên Chiểu |
| BUYER | `buyer20@seed.vmarket.test` | Bùi Minh Hùng, Cẩm Lệ |
| BUYER | `buyer21@seed.vmarket.test` | Trần Thu Dũng, Hòa Vang |
| BUYER | `buyer22@seed.vmarket.test` | Nguyễn Thị Tuấn, Hải Châu |
| BUYER | `buyer23@seed.vmarket.test` | Lê Ngọc Mai, Thanh Khê |
| BUYER | `buyer24@seed.vmarket.test` | Ngô Thị Quỳnh, Sơn Trà |
| BUYER | `buyer25@seed.vmarket.test` | Ngô Gia Giang, Ngũ Hành Sơn |
| BUYER | `buyer26@seed.vmarket.test` | Ngô Thị Nga, Liên Chiểu |
| BUYER | `buyer27@seed.vmarket.test` | Nguyễn Thị Tâm, Cẩm Lệ |
| BUYER | `buyer28@seed.vmarket.test` | Ngô Minh Quân, Hòa Vang |
| BUYER | `buyer29@seed.vmarket.test` | Nguyễn Thị Trung, Hải Châu |
| BUYER | `buyer30@seed.vmarket.test` | Lê Thị Mai, Thanh Khê |
| BUYER | `buyer31@seed.vmarket.test` | Phạm Thị An, Sơn Trà |
| BUYER | `buyer32@seed.vmarket.test` | Đỗ Văn Trang, Ngũ Hành Sơn |
| BUYER | `buyer33@seed.vmarket.test` | Huỳnh Thị Quỳnh, Liên Chiểu |
| BUYER | `buyer34@seed.vmarket.test` | Huỳnh Thị Quân, Cẩm Lệ |
| BUYER | `buyer35@seed.vmarket.test` | Huỳnh Thị Trang, Hòa Vang |
| BUYER | `buyer36@seed.vmarket.test` | Hoàng Thị Quân, Hải Châu |
| BUYER | `buyer.chua-xac-thuc@seed.vmarket.test` | chưa xác thực |
| BUYER | `buyer.bi-khoa@seed.vmarket.test` | bị khoá |

Ghi chú buyer là tên và quận của địa chỉ mặc định. `buyer01` và shop "Shop Thời Trang Minh Hương" có
đơn ở mọi trạng thái, phù hợp để demo đủ 4 vai: `buyer01` → `seller.minh-huong-fashion` →
`shipper.hai-chau` → `admin`.
