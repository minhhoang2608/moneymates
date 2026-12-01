<p align="center">
  <img src="apps/mobile/assets/icon.png" alt="Logo MoneyMates" width="112" />
</p>

<h1 align="center">MoneyMates</h1>

<p align="center">
  Quét QR, trả tiền và ghi chi tiêu trong một lần. Đi chơi nhóm thì chia tiền rõ ràng, đòi tiền bằng mã QR.
</p>

## Video hướng dẫn

<div align="center">

https://github.com/user-attachments/assets/01ffcc02-02bc-4d65-a185-1ae72505ed1c

_Video dài 2 phút 50 giây, không có tiếng. Hình minh hoạ dùng dữ liệu mẫu, giao diện thực tế có thể khác đôi chút._

</div>

## Giới thiệu

MoneyMates là ứng dụng quản lý chi tiêu dành cho người Việt. Bạn quét mã VietQR, MoneyMates ghi lại khoản chi rồi mở app ngân hàng để bạn chuyển tiền, nên không phải nhập lại lần nữa. Dữ liệu chi tiêu lưu trên điện thoại của bạn, không cần tạo tài khoản.

> MoneyMates không giữ tiền và không chuyển tiền thay bạn. Việc chuyển khoản luôn do bạn xác nhận trong app ngân hàng hoặc ví.

## App làm được gì

- **Quét QR để trả tiền:** vừa thanh toán vừa có sẵn giao dịch trong sổ chi tiêu.
- **Ghi nhanh bằng nhiều cách:** nhập tay, nói một câu, hoặc chụp bill.
- **Nhận biên lai:** chia sẻ biên lai từ app ngân hàng sang MoneyMates để ghi lại khoản đã chuyển.
- **Chi tiêu nhóm:** chia đều, chia theo số tiền hoặc theo tỷ lệ, biết ai còn phải trả bao nhiêu.
- **Đòi tiền bằng QR:** mỗi người một mã VietQR có sẵn số tiền.
- **Thống kê:** tổng chi từng tháng, danh mục tốn nhiều nhất, cảnh báo khi chi lệch hơn 20% so với tháng trước.

## Cài đặt

MoneyMates đang trong giai đoạn thử nghiệm, **chưa có trên Google Play và App Store**. Hiện có bản APK thử nghiệm cho Android (máy 64-bit):

1. Trên điện thoại, mở trang [Releases](../../releases) và chọn bản mới nhất ở trên cùng.
2. Tải file `.apk` ở mục **Assets**, rồi mở file để cài.
3. Nếu Android hỏi, cho phép cài app từ nguồn này. Google Play Protect có thể cảnh báo vì app có tính năng đọc thông báo ngân hàng (mặc định tắt). Bạn chỉ nên cài file tải từ chính trang này.

Bản thử nghiệm ký bằng khoá debug. Bản chính thức sau này dùng khoá khác, nên có thể phải gỡ bản cũ rồi cài lại, và gỡ app sẽ mất dữ liệu.

Bản dùng thử cho iPhone chưa được phát hành.

## Bắt đầu

Lần đầu mở app có 4 bước, bước nào cũng có thể chọn **Để sau**:

1. **Tên và ảnh** để nhận ra bạn trong các nhóm.
2. **App thanh toán** bạn hay dùng. Chỉ những app bạn chọn mới hiện khi thanh toán.
3. **Quyền:** camera, ảnh, micro và (chỉ Android) thông báo ngân hàng.
4. **Tài khoản nhận tiền** để bạn bè chuyển trả cho bạn.

Muốn xem lại, vào **Hồ sơ → Hướng dẫn lần đầu**.

## Hướng dẫn sử dụng

### Trả tiền bằng mã QR

1. Bấm nút **QR** ở giữa thanh dưới cùng, đưa mã vào khung hoặc chọn ảnh QR từ thư viện.
2. Kiểm tra số tiền, nội dung và danh mục. Ở dòng **Ghi vào**, chọn **Cá nhân** hoặc một nhóm.
3. Xem app ở mục **Thanh toán bằng**, bấm **Đổi ›** nếu muốn dùng app khác.
4. Bấm **Thanh toán**. Giao dịch được lưu ngay và app ngân hàng mở ra.

Tuỳ ngân hàng, bước tiếp theo sẽ khác nhau:

| Nhãn trong app  | Ngân hàng                           | Bạn cần làm                                                                                            |
| --------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **Tự điền**     | MB Bank, VietinBank, BIDV, ACB, OCB | Kiểm tra thông tin đã điền sẵn rồi xác nhận                                                            |
| **Quét ảnh QR** | Các ngân hàng và ví khác            | Làm theo hướng dẫn trên màn hình. Thường là mở quét QR trong app ngân hàng, vào Ảnh, chọn ảnh đầu tiên |

Ảnh QR tạm được xoá khi bạn quay lại MoneyMates, nếu app có quyền xoá ảnh; trên iPhone, hệ thống sẽ hỏi bạn xác nhận. Không muốn lưu ảnh? Vào **Cài đặt → Khi app không tự điền → Không lưu ảnh** để sao chép số tài khoản, số tiền và nội dung rồi dán vào app ngân hàng.

Nếu cuối cùng bạn không chuyển tiền, hãy vào **Lịch sử** để xoá giao dịch đó.

### Ghi một khoản thu hoặc chi

Dùng ba nút ở **Tổng quan**, hoặc bấm **+** ở bất kỳ tab nào.

- **Nhập tay:** gõ được kiểu `50k`, `1tr2`.
- **Voice:** giữ nút micro và nói, ví dụ "ăn phở 50 nghìn", rồi thả ra và kiểm tra kết quả.
- **Chụp bill:** chụp hoặc chọn ảnh, AI đọc tổng tiền, tên quán, ngày và gợi ý danh mục. Cần có mạng. Hãy kiểm tra lại trước khi lưu.

### Ghi từ biên lai chuyển khoản

Trong app ngân hàng, bấm **Chia sẻ** ở biên lai rồi chọn **MoneyMates**. Nếu biên lai khớp với một khoản bạn vừa thanh toán, app tự đính kèm và đánh dấu đã trả. Nếu không khớp, bạn kiểm tra thông tin rồi bấm **Ghi giao dịch** để lưu thành khoản mới.

### Chi tiêu nhóm và đòi tiền

1. Vào **Nhóm → Tạo nhóm**, đặt tên, thêm thành viên và chọn tài khoản nhận tiền.
2. Thêm chi tiêu: chọn **Người chi**, rồi chia đều, theo số tiền hoặc theo tỷ lệ.
3. Khi cần chốt, bấm **Tổng kết & đòi tiền** để xem mỗi người đã chi và phải chịu bao nhiêu.
4. Bấm **QR** cạnh tên một người để đưa họ quét, hoặc tải ảnh gửi qua Zalo/Messenger.
5. Nhận được tiền thì bấm **Đã trả**.

MoneyMates tổng kết theo kiểu **Tôi thu hộ**: mọi người chỉ chuyển cho bạn hoặc nhận từ bạn, không phải chuyển chéo cho nhau.

### Xem lại chi tiêu

- **Tổng quan:** tổng chi trong tháng (gồm cả phần của bạn trong các nhóm), danh mục tốn nhiều nhất và giao dịch gần đây.
- **Lịch sử:** tìm theo ghi chú hoặc tên quán, lọc theo tháng, danh mục, nguồn tiền. Vuốt một dòng để xoá, có thể **Hoàn tác**.
- **Thống kê:** chi và thu theo danh mục, xu hướng 6 tháng gần nhất.

### Tuỳ chỉnh

Vào **Hồ sơ** để quản lý tài khoản nhận tiền và danh mục. Trong **Cài đặt** có thể:

- Bật, tắt và sắp xếp app thanh toán.
- Tự nhận biết chuyển khoản qua thông báo ngân hàng (Android, tuỳ chọn).
- Bật cảnh báo chi tiêu và quản lý nguồn tiền.
- Khoá app bằng Face ID hoặc vân tay.

## Dữ liệu và quyền riêng tư

- **Sổ chi tiêu nằm trên máy.** Không cần đăng nhập. Phiên bản này chưa có sao lưu và đồng bộ, nên **xoá app hoặc mất máy là mất dữ liệu**.
- **Chụp bill** gửi ảnh bill qua máy chủ MoneyMates đến dịch vụ AI để đọc. App hỏi bạn trước khi gửi lần đầu.
- **Voice** dùng dịch vụ nhận dạng giọng nói của điện thoại. Câu nào quy tắc trên máy chưa hiểu rõ thì phần chữ được gửi lên AI để tách thông tin.
- **Tự điền** mở app ngân hàng qua liên kết của VietQR, trong đó có thông tin chuyển khoản.
- **Biên lai và thông báo ngân hàng** được xử lý ngay trên máy. Quyền đọc thông báo tắt theo mặc định và tắt lại được bất cứ lúc nào.

## Câu hỏi thường gặp

**Dùng được khi không có mạng không?** Được, với nhập tay, chi tiêu nhóm, lịch sử và thống kê. Chụp bill cần mạng. Nhận dạng giọng nói có cần mạng hay không tuỳ điện thoại.

**Sao app ngân hàng của tôi không tự điền?** Chỉ một số ngân hàng hỗ trợ. Với các ngân hàng còn lại, bạn dùng ảnh QR hoặc dán thông tin.

**Không thấy app ngân hàng của tôi?** Dùng ô tìm kiếm trong danh sách app thanh toán, hoặc bật app đó trong **Cài đặt → App thanh toán**.

**Giao dịch được lưu nhưng tôi chưa chuyển tiền?** Vào **Lịch sử** và xoá giao dịch đó.

## Góp ý và báo lỗi

Hãy [mở một issue](../../issues) và ghi rõ máy, ngân hàng và các bước xảy ra lỗi. Issue là công khai, nên đừng gửi ảnh có số tài khoản hoặc thông tin cá nhân.

Bạn muốn tham gia phát triển? Xem [CONTRIBUTING.md](CONTRIBUTING.md) (tiếng Anh).
