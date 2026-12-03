# Chính sách và hướng dẫn mua hàng VMarket

Nội dung biên soạn từ đặc tả yêu cầu VMarket (docs/SRS-VMarket.md). Mỗi mục `##` là một
đoạn tri thức độc lập; sửa file rồi chạy `python manage.py ingest` để cập nhật chatbot.

## Chính sách đổi trả hàng, trả hàng trong bao lâu

Bạn được yêu cầu trả hàng trong vòng 7 ngày kể từ khi đơn ở trạng thái "Đã giao". Lý do được chấp nhận: sản phẩm lỗi, không đúng mô tả, giao thiếu hoặc giao sai. Mỗi sản phẩm trong đơn chỉ được yêu cầu trả hàng một lần. Quá 7 ngày kể từ khi "Đã giao", hệ thống không cho tạo yêu cầu trả hàng.

## Cách tạo yêu cầu trả hàng

Mở chi tiết đơn hàng, chọn "Yêu cầu trả hàng", chọn sản phẩm cần trả, chọn lý do (lỗi, không đúng mô tả, giao thiếu hoặc sai) và tải lên tối đa 5 ảnh hoặc video minh chứng. Yêu cầu được tạo ở trạng thái "Chờ người bán xử lý" và người bán được thông báo.

## Người bán (seller) xử lý yêu cầu trả hàng trong bao lâu, bị từ chối trả hàng thì làm gì

Người bán chấp nhận hoặc từ chối (kèm lý do) yêu cầu trả hàng trong 48 giờ. Nếu người bán không phản hồi sau 48 giờ, yêu cầu tự động chuyển cho quản trị viên xử lý. Nếu người bán từ chối, bạn được khiếu nại lên quản trị viên; quản trị viên xem minh chứng của hai bên và ra quyết định cuối cùng.

## Hoàn tiền khi trả hàng hoặc hủy đơn đã thanh toán, bao giờ được hoàn tiền

Khi yêu cầu trả hàng được chấp nhận, hàng được thu hồi về gian hàng và người bán xác nhận đã nhận lại hàng, sau đó hệ thống ghi nhận hoàn tiền. Đơn đã thanh toán qua VNPay mà bị hủy cũng được ghi nhận hoàn tiền. Quản trị viên xác nhận hoàn tiền bằng chuyển khoản thủ công; trạng thái hoàn tiền đi từ "Chờ hoàn" sang "Đã hoàn". Với đơn COD, tiền mặt được hoàn theo xác nhận của hai bên hoặc quản trị viên.

## Phương thức thanh toán VNPay và COD

VMarket hỗ trợ hai phương thức thanh toán: thanh toán trực tuyến qua VNPay (được chuyển sang trang VNPay để thanh toán bằng thẻ hoặc mã QR) và COD – thanh toán bằng tiền mặt khi nhận hàng. Đơn COD chuyển thẳng sang trạng thái "Chờ xác nhận".

## COD là gì, thanh toán khi nhận hàng

COD (Cash On Delivery) là thanh toán bằng tiền mặt khi nhận hàng. Bạn chọn COD ở bước đặt hàng; đơn chuyển thẳng sang trạng thái "Chờ xác nhận" và shipper thu tiền khi giao hàng thành công.

## Thời hạn thanh toán VNPay, hết hạn thanh toán thì sao

Với đơn chọn VNPay, bạn có 15 phút để thanh toán trên trang VNPay. Trong thời hạn này bạn có thể thanh toán lại nếu chưa thành công. Hết hạn mà chưa thanh toán, hệ thống tự động hủy đơn, hoàn lại tồn kho và thông báo cho bạn; bạn có thể đặt lại đơn mới.

## Cách đặt hàng

Thêm sản phẩm (theo biến thể như màu sắc, kích cỡ) vào giỏ hàng, vào trang thanh toán, chọn địa chỉ giao hàng và phương thức thanh toán (VNPay hoặc COD) rồi xác nhận đặt hàng. Khi vào trang thanh toán hệ thống kiểm tra lại giá và tồn kho mới nhất, cảnh báo nếu sản phẩm hết hàng hoặc đổi giá. Giỏ có sản phẩm của nhiều gian hàng sẽ được tách thành các đơn riêng theo từng gian hàng.

## Hủy đơn hàng

Bạn được hủy đơn khi đơn đang "Chờ thanh toán" hoặc "Chờ xác nhận" (người bán chưa xác nhận). Hủy trong chi tiết đơn, hoặc nhắn trợ lý "hủy đơn #mã đơn" rồi bấm xác nhận. Khi đơn đã được xác nhận và đang chuẩn bị hàng, bạn cần liên hệ người bán. Hủy đơn thì tồn kho được hoàn lại; đơn đã thanh toán VNPay được ghi nhận hoàn tiền.

## Các trạng thái của đơn hàng

Đơn hàng đi qua các trạng thái: Chờ thanh toán (đơn VNPay chưa trả tiền), Chờ xác nhận, Đang chuẩn bị hàng, Đang giao, Đã giao, Hoàn thành. Ngoài ra có các nhánh Đã hủy, Giao không thành công (đang hoàn về shop) và Đã hoàn trả cho shop. Đơn "Đã giao" tự chuyển "Hoàn thành" sau 7 ngày nếu không có yêu cầu trả hàng.

## Theo dõi đơn hàng và vị trí shipper giao hàng

Bạn xem lịch sử và chi tiết đơn trong mục Đơn hàng của tôi, chọn "Theo dõi giao hàng". Bản đồ vị trí shipper chỉ hiện sau khi shipper đã lấy hàng, kèm đường đi dự kiến theo đường bộ và thời gian còn lại; trước đó bạn thấy các bước: chờ gian hàng bàn giao, đang tìm shipper, đã có shipper. Tên và số điện thoại shipper hiện khi đơn đã được phân công. Bạn cũng có thể hỏi trợ lý "đơn hàng của tôi tới đâu rồi" sau khi đăng nhập.

## Giao hàng thất bại, giao lại

VMarket giao hàng bằng đội shipper nội bộ. Mỗi đơn được giao tối đa 3 lần, hai lần giao cách nhau ít nhất 2 giờ. Shipper ghi lý do mỗi lần thất bại: không liên lạc được khách, khách hẹn giao lại, sự cố phía shipper… thì đơn được giao lại; khách từ chối nhận hàng hoặc sai địa chỉ thì đơn được hoàn về gian hàng ngay. Hết 3 lần mà chưa giao được, đơn chuyển sang hoàn về gian hàng; khi gian hàng xác nhận đã nhận lại hàng, đơn đã thanh toán VNPay được hoàn tiền. Bạn hỏi trợ lý "đơn #mã đơn sao giao thất bại" để xem lý do và giờ giao lại dự kiến.

## Phí giao hàng, phí ship bao nhiêu

Hiện VMarket miễn phí giao hàng cho mọi đơn, tổng tiền bạn trả bằng tiền hàng. Phí giao không phụ thuộc khoảng cách hay số lượng sản phẩm.

## Khu vực giao hàng, có giao tỉnh khác không, giao trong bao lâu

VMarket hiện giao trong thành phố Đà Nẵng, gồm 7 khu: Hải Châu, Thanh Khê, Sơn Trà, Ngũ Hành Sơn, Liên Chiểu, Cẩm Lệ và Hòa Vang. Chưa giao ra tỉnh khác. Sau khi người bán bàn giao hàng, hệ thống tìm shipper đang trong ca ở khu phù hợp; đơn thường được giao trong ngày, thời gian còn lại hiện trên bản đồ theo dõi.

## Một giỏ hàng nhiều gian hàng thì giao thế nào

Giỏ có sản phẩm của nhiều gian hàng được tách thành các đơn riêng theo từng gian hàng. Mỗi đơn có mã, trạng thái và lượt giao riêng, nên các đơn có thể tới vào thời điểm khác nhau.

## Đánh giá sản phẩm

Bạn đánh giá sản phẩm từ 1 đến 5 sao, kèm bình luận và tối đa 5 ảnh, cho sản phẩm thuộc đơn đã "Hoàn thành". Mỗi sản phẩm trong đơn chỉ đánh giá một lần. Người bán có thể trả lời công khai đánh giá trong gian hàng của mình.

## Đăng ký tài khoản và xác thực email OTP

Bạn đăng ký tài khoản bằng email và mật khẩu. Hệ thống kiểm tra email trùng và độ mạnh mật khẩu, sau đó gửi email xác thực tài khoản (mã OTP). Khách chưa đăng nhập vẫn duyệt danh mục, tìm kiếm, xem sản phẩm và hỏi chatbot thông tin chung; muốn mua hàng cần có tài khoản.

## Quên mật khẩu, đổi mật khẩu, tài khoản bị khóa đăng nhập

Nếu quên mật khẩu, chọn "Quên mật khẩu" để nhận email chứa mã đặt lại mật khẩu có thời hạn. Khi đã đăng nhập, bạn đổi mật khẩu trong hồ sơ cá nhân và cần nhập mật khẩu hiện tại. Tài khoản bị khóa tạm thời sau 5 lần đăng nhập sai liên tiếp.

## Sổ địa chỉ giao hàng và hồ sơ cá nhân

Trong hồ sơ cá nhân bạn cập nhật họ tên, ảnh đại diện, số điện thoại, ngày sinh, giới tính. Sổ địa chỉ cho phép thêm, sửa, xóa địa chỉ giao hàng và đặt một địa chỉ mặc định.

## Đăng ký mở gian hàng (mở shop bán hàng), trở thành người bán

Người mua có thể đăng ký mở gian hàng với tên, mô tả, logo và thông tin liên hệ. Hồ sơ ở trạng thái "Chờ duyệt" cho đến khi quản trị viên phê duyệt hoặc từ chối (kèm lý do). Sau khi được duyệt, người bán quản lý sản phẩm, tồn kho và đơn hàng của gian hàng mình.

## Tìm kiếm sản phẩm bằng từ khóa và hình ảnh

Bạn tìm sản phẩm theo tên hoặc mô tả, gõ tiếng Việt có dấu hoặc không dấu đều được và hệ thống chịu được lỗi chính tả. Bạn cũng có thể tải lên hoặc chụp một ảnh (tối đa 10 MB) để tìm sản phẩm tương tự. Kết quả lọc được theo khoảng giá, danh mục và sắp xếp theo mới nhất, bán chạy, giá.

## Liên hệ hỗ trợ, khiếu nại

Với thắc mắc về một sản phẩm hoặc đơn hàng cụ thể, bạn liên hệ người bán qua trang gian hàng. Khi có tranh chấp giữa người mua và người bán, quản trị viên VMarket tiếp nhận và xử lý khiếu nại. Bạn cũng có thể nhắn trợ lý "gặp nhân viên hỗ trợ" để tạo phiếu hỗ trợ gửi quản trị viên. Khi quản trị viên trả lời, bạn nhận thông báo và xem câu trả lời trong mục Phiếu hỗ trợ của trợ lý; bạn có thể đóng phiếu khi đã được giải quyết.

## Trợ lý VMarket làm được gì

Trợ lý trả lời chính sách mua hàng, đổi trả, thanh toán, giao hàng; tìm sản phẩm theo tên và khoảng giá (ví dụ "tìm áo polo dưới 300k"); tra cứu trạng thái, giao hàng, thanh toán và hoàn tiền của đơn của bạn; hủy đơn chưa được xác nhận; tạo phiếu hỗ trợ gửi quản trị viên. Trợ lý nhớ đơn và sản phẩm vừa nhắc trong cuộc trò chuyện, nên bạn hỏi tiếp "còn đơn thứ 2 thì sao" được. Bạn đánh giá 👍/👎 mỗi câu trả lời để trợ lý được cải thiện.
