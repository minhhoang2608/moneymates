# MoneyMates – Plan chức năng & giao diện

Phiên bản: **v1.1** · Cập nhật: 24/12/2026 · Hoàng Lê

## Thay đổi ở v1.1

**v1.1 là bản đang làm.** App bỏ phần chi tiêu cá nhân và chỉ tập trung vào **chi tiêu nhóm**, có giao diện mới và trợ lý AI tên **Mate**. Nội dung các mục bên dưới đã là yêu cầu mới; chỗ nào khác bản trước (v1, v1.0.1) thì làm theo bản này.

App hiện có trên `dev` là v1.0.1. Danh sách dưới đây là **việc cần làm**, kể cả phần gỡ bỏ. Một mục vẫn là việc mới dù phần cũ của nó đã có ticket đóng.

| # | Việc | Loại | Mục | Cần xong trước |
| --- | --- | --- | --- | --- |
| A | Bỏ chi tiêu cá nhân, khoản thu và nguồn tiền khỏi giao diện; mọi khoản chi phải thuộc một nhóm; dữ liệu cũ giữ lại, chỉ ẩn | Gỡ bỏ | 3 | – |
| B | Bỏ tự nhận biết chuyển khoản qua thông báo ngân hàng, gồm quyền, màn giải thích và phần native | Gỡ bỏ | 1 | – |
| C | Màu mới, logo mới, giao diện Sáng / Tối / Tự động, thống nhất chính tả | Đổi | 6, 8 | – |
| D | Thanh bar trên mọi trang và nút + bung vòng cung | Đổi | Màn hình & điều hướng | C |
| E | Home có lịch theo tháng | Đổi | 3 | A, C |
| F | Lịch sử và Chi tiết nhóm: sửa, xoá, popup xác nhận, cảnh báo khi đã có người trả | Đổi | 3b | A, C |
| G | Khung "Thêm chi tiêu" chung cho Nhập tay, Voice, Chụp bill, Sửa | Đổi | 2 | A, C |
| H | Mate – trợ lý chi tiêu nhóm (chữ và giọng nói) | Mới | 2b | G |
| I | Chia theo món từ bill | Mới | 2c | G |
| J | Trả một phần | Mới | 4b | C |
| K | Gửi tổng kết thành ảnh | Mới | 4c | C |
| L | Nhìn lại chuyến đi | Mới | 4d | C |
| M | Sao lưu và khôi phục | Mới | 6d | A, C |
| N | Hướng dẫn lần đầu theo giao diện mới, không còn bước thông báo ngân hàng | Đổi | 6c | B, C |
| O | Hiệu năng: đo và đạt các mức ở mục 9 | Đổi | 9 | E, F, G, H |
| P | Tiền tệ theo nhóm: chọn tiền tệ khi tạo nhóm, tiền tệ mặc định trong Cài đặt, ghi và chia khoản chi theo tiền của nhóm | Mới | 4e | G |
| Q | Tỷ giá theo nhóm (không bắt buộc), hiện cả hai loại tiền; Tổng kết, trả một phần, QR và Gửi tổng kết bằng tiền Việt | Mới | 4e | P, J, K |
| R | Home, Lịch sử, Thống kê, trang Nhóm với nhóm ngoại tệ, dòng "Chưa quy đổi" | Mới | 4e | Q, E, F |
| S | Voice, Mate, Chụp bill và Quét QR khi ghi vào nhóm ngoại tệ | Mới | 4e | Q, H |

Hiệu năng (mục 9) là yêu cầu của **mọi** việc A–N, không để dồn tới cuối; việc O là lần đo tổng.

A, B, C làm trước vì các mục khác dựa vào đó.

## Tổng quan & giả định

App ghi và chia chi tiêu nhóm trên iOS và Android: đi chơi, ăn trưa văn phòng, ở trọ. Ghi một khoản nhanh nhất có thể: quét QR rồi chuyển sang app bank/ví, nhập tay, nói, chụp bill, hoặc nhắn cho Mate. App tính ai còn thiếu ai và tạo QR để đòi tiền.

**Tên app: MoneyMates** — logo "Hai đồng xu" (có ký tự $), màu gradient mới, xem `docs/design/logo/icon.svg`. Tên trên store dự kiến kèm phụ đề, ví dụ "MoneyMates: Chia tiền nhóm"; cần tra trùng tên trên App Store / Google Play trước khi phát hành.

Tech stack xem ở file `tech-stack.md`. Giao diện: `docs/design/README.md` (bản gốc: [MoneyMates v2 – Chỉ chi tiêu nhóm](https://claude.ai/artifact/XwPwn3kk2jcSJ6js2SB8v4)).

**Đã chốt**

- App chỉ quản lý chi tiêu nhóm. Khoản chi nào cũng thuộc một nhóm. Không có khoản thu, không có nguồn tiền.
- Dữ liệu lưu trên máy, phần lõi chạy offline; chỉ AI cần mạng. Không đăng nhập, không sync.
- Bấm "Thanh toán" ở flow QR là lưu khoản chi ngay, không có trạng thái Pending. Khoản lỗi thì user tự xoá.
- Quét QR thì người chi là Tôi; các cách khác chọn được người chi.
- Quyết toán kiểu "Tôi thu hộ": mọi người chỉ trả/nhận với Tôi.
- **Không trả tiền cho người khác qua app:** "Bạn cần trả" chỉ để biết. User tự chuyển ngoài app rồi bấm "Đã trả". App không lưu tài khoản ngân hàng của thành viên.
- Mọi con số "đã chi" trên Home, Lịch sử, Thống kê là **phần của Tôi** trong các nhóm (trả 1tr cho 4 người thì tính 250k).
- Danh mục có bộ mặc định luôn tồn tại và user được thêm/sửa/xoá danh mục riêng.
- AI dùng model free của OpenRouter qua endpoint Django; key nằm trên server, không nằm trong app.
- Mate chỉ làm việc liên quan tới chi tiêu nhóm, mọi câu khác đều từ chối (mục 2b).

## Phạm vi theo phase

| Phase | Nội dung |
| --- | --- |
| v1 và v1.0.1 (đã xong) | Quét QR + mở app bank/ví; nhập tay; voice; chụp bill; danh mục; nhóm, chia tiền, Tổng kết, QR đòi tiền; thống kê; hướng dẫn lần đầu; trang App thanh toán; ảnh QR tạm tự xoá; nhận biên lai qua Chia sẻ |
| **v1.1 (đang làm)** | Các việc A–S ở bảng đầu trang |
| Để sau v1.1 | Nhắc nợ; ngân sách chuyến đi; khoản lặp lại; khoá/lưu trữ trip |
| Sau này | Đăng nhập + sync nhiều máy; mời thành viên nhóm bằng tài khoản thật (email/SĐT), nhóm dùng chung nhiều máy |
| Khi phổ biến app – Free / Pro | Xem mục 7 |
| Đã loại | Chi tiêu cá nhân, khoản thu, nguồn tiền; tự nhận biết chuyển khoản qua thông báo ngân hàng; đọc SMS ngân hàng; widget; lưu người nhận; trả tiền cho thành viên qua app |

## Chức năng chi tiết

### 1. Quét QR thanh toán

Quét xong là vào màn xác nhận; bấm Thanh toán thì lưu khoản chi rồi mới chuyển app.

```mermaid
flowchart LR
    A[Quét QR<br/>camera hoặc ảnh] --> B{Mã có sẵn<br/>số tiền?}
    B -- có --> C[Màn xác nhận<br/>danh mục, nhóm, app]
    B -- không --> D[Nhập số tiền] --> C
    C --> E[Bấm Thanh toán<br/>lưu khoản chi ngay]
    E --> F{App hỗ trợ<br/>autofill?}
    F -- có --> G[Mở app bank/ví<br/>đã điền STK, số tiền]
    F -- không --> H[Tạo lại ảnh QR, lưu album MoneyMates<br/>copy STK, gửi ảnh hoặc mở app]
    G --> I[Xác nhận chuyển trong app]
    H --> I
    I --> J[Quay lại MoneyMates<br/>coi là đã trả, xoá ảnh QR tạm<br/>banner Hoàn tác]
```

Mục tiêu: nhập số tiền trong MoneyMates → app ngân hàng mở ra → thanh toán, càng ít bước càng tốt. Dùng được với **mọi app ngân hàng/ví có trong VietQR**, không chỉ vài app cố định. App không nhận điền sẵn vẫn đi tiếp được nhờ ảnh QR và clipboard. Không chuyển thì user bấm "Hoàn tác" trên banner hoặc xoá trong Lịch sử.

**Nguyên tắc từ v1.0.1: ít thao tác nhất.** App tự chọn sẵn, không hỏi lại những gì đoán được, cho "Hoàn tác" thay vì hỏi xác nhận. Quét QR có sẵn số tiền với ngân hàng đã dùng: mở Quét → **Thanh toán** → thao tác trong app ngân hàng → quay lại; không có sheet hay câu hỏi nào, kể cả lần đầu.

1. Mở camera từ mục **Quét QR** của nút **+** (có nút chọn ảnh QR từ thư viện).
2. Đọc mã VietQR trên máy: ngân hàng, số tài khoản, tên người nhận (nếu có), số tiền, nội dung.
3. Màn xác nhận:
    - Mã có số tiền → điền sẵn (cho sửa nếu mã tĩnh). Mã không có → bàn phím số bật sẵn.
    - Danh mục được chọn sẵn tự động (xem "Tự chọn danh mục" ở mục 2), đổi được; ghi chú; và dòng "Ghi vào" (nhóm mặc định theo quy tắc ở mục 4; người chi = Tôi, chia đều). Chưa có nhóm nào được chọn thì dòng này ghi "Chưa chọn nhóm" + "Chọn ›", nút chính ghi "Chọn nhóm để tiếp tục" và chưa thanh toán được.
    - App thanh toán **được chọn sẵn**: app đã dùng lần trước với ngân hàng đó → app của ngân hàng trong mã QR → app đầu tiên trong danh sách đang bật. Hiện thành **một dòng** "<app> · nhãn · Đổi ›" (giống dòng "Ghi vào").
    - "Đổi ›" mở bottom sheet chọn app: chỉ các app **đang bật** (xem mục 6), ngân hàng trong mã QR luôn có mặt; ô tìm kiếm tìm được cả app đang ẩn; có lối vào "Quản lý app thanh toán". Mỗi dòng có nhãn **"Tự điền"** (app nhận điền sẵn) hoặc **"Quét ảnh QR"** (các app khác).
    - Ví điện tử: MoMo, **ZaloPay**, **VNPay** (loại "Quét ảnh QR"). Scheme và package Android của ZaloPay, VNPay lấy từ nguồn chính thức hoặc kiểm tra trên máy thật, không đoán; khai báo trong `<queries>` và `LSApplicationQueriesSchemes`.
    - Danh sách app lấy từ API (`GET /banks/apps`, server gộp danh sách deeplink và ngân hàng của VietQR, cache khoảng 24 giờ, VietQR lỗi thì trả bản tốt gần nhất). App có sẵn một bản danh sách để chạy offline và lần mở đầu. App không gọi VietQR trực tiếp.
4. Bấm **Thanh toán** → lưu khoản chi → mở app đã chọn:
    - App hỗ trợ autofill (hiện có MB Bank, VietinBank iPay, BIDV SmartBanking, ACB ONE, OCB OMNI) → mở link `dl.vietqr.io/pay` để app mở thẳng màn chuyển tiền đã điền STK, số tiền, nội dung. Có một bước chuyển nhanh qua trình duyệt, đó là cơ chế của VietQR.
    - App không hỗ trợ (Techcombank, TPBank, Vietcombank, MoMo…) → không qua trình duyệt:
        - Tạo lại ảnh VietQR với đúng ngân hàng, STK, số tiền và nội dung đã xác nhận (đen trên trắng, viền trắng 4 ô, không có tag tên merchant để app bank đọc được). Ảnh gửi sang app bank **chỉ có mã QR**, không chữ, không logo (màn `QrHandoff`). Copy STK vào clipboard.
        - Ảnh được lưu và xoá theo mục 1b (không phải lúc nào cũng vào thư viện ảnh).
        - Android: gửi thẳng ảnh QR sang app đó (chia sẻ ảnh tới đúng package). App không nhận ảnh thì mở app; mở không được thì thử scheme riêng, cuối cùng là link VietQR.
        - iOS: mở app; ảnh QR đã nằm sẵn trong album.
        - Hướng dẫn nằm **ngay dưới nút Thanh toán** của màn xác nhận: "Trong <bank>: Quét QR → Ảnh → chọn ảnh đầu tiên. Ảnh QR tạm tự xoá khi bạn quay lại." Từ v1.0.1 **bỏ bottom sheet hướng dẫn lần đầu** (thêm một lần chạm không cần thiết).
        - iOS: user có thể chọn "Không lưu ảnh" trong Cài đặt (mục 6): app chỉ copy STK, số tiền, nội dung để dán vào màn chuyển tiền, không có ảnh nào.
    - App chưa cài hoặc không mở được → báo ngắn, thông tin đã nằm trong clipboard.
    - QR merchant không phải VietQR chuyển khoản → bắt nhập số tiền, lưu ảnh QR, mở app.
    - Không tự động thao tác trong app ngân hàng (accessibility, overlay…) và không dùng deeplink riêng không công khai.
5. Quay lại app thì thấy banner "Đã lưu <số tiền> · <nội dung>" có nút **Hoàn tác**, và (nếu có ảnh QR) "Đã xoá ảnh QR tạm · **Mở lại <bank>**" (tạo lại ảnh mới rồi mở app). Banner tự ẩn sau vài giây. Từ v1.0.1 **không hỏi "Đã thanh toán xong chưa?"**: khoản chi coi là đã trả khi một trong các điều sau xảy ra trước:
    - Biên lai được chia sẻ vào và khớp (mục 1c).
    - User quay lại MoneyMates sau **ít nhất 60 giây** kể từ lúc bấm Thanh toán.
    App vẫn nhớ theo từng ngân hàng xem gửi ảnh thẳng có chạy không (dựa vào các tín hiệu trên thay cho câu hỏi), lần sau chọn cách chuyển nhanh nhất đã biết.

**Bỏ ở v1.1 – tự nhận biết chuyển khoản qua thông báo ngân hàng.** Gỡ toàn bộ: công tắc trong Cài đặt, màn giải thích, dòng quyền ở hướng dẫn lần đầu, quyền đọc thông báo trong app Android, phần native và các quy tắc đọc thông báo. App không còn xin quyền này. Giữ nguyên ảnh QR tạm tự xoá (1b) và nhận biên lai (1c).

### 1b. Ảnh QR tạm: lưu ít nhất, xoá sớm nhất

Ảnh lạ trong thư viện ảnh là điều user khó chịu nhất, nên ảnh QR chỉ được tạo khi thật cần và bị xoá sớm nhất có thể.

- **App tự điền** (link VietQR): không bao giờ tạo ảnh.
- **Android:**
    - Ngân hàng đã biết là nhận ảnh gửi thẳng → chỉ dùng file tạm trong bộ nhớ của app, **không vào thư viện ảnh**.
    - Ngân hàng chưa biết hoặc không nhận ảnh gửi thẳng → lưu vào album "MoneyMates" và **xoá ngay khi user quay lại MoneyMates, không hiện hộp thoại** (Android 10+ cho app xoá ảnh do chính nó tạo). Xoá hẳn, không vào thùng rác.
- **iOS:** lưu vào album "MoneyMates"; xoá khi user quay lại MoneyMates, **một hộp thoại hệ thống cho tất cả ảnh đang chờ** (iOS bắt buộc hỏi, ảnh còn trong "Đã xoá gần đây" 30 ngày). User chọn "Không lưu ảnh" thì không có ảnh và không có hộp thoại.
- Xoá sớm hơn khi biên lai khớp.
- Ghi lại id của ảnh cho mỗi lần chuyển để xoá đúng ảnh. Ảnh còn sót (app bị tắt, user không quay lại) được gom và xoá một lần khi mở app, nếu đã quá 24 giờ.
- Quyền Ảnh trên iOS phải là đọc/ghi (chế độ "Ảnh đã chọn" là đủ, vì ảnh do app tạo tự nằm trong phần được chọn). Nếu user chỉ cho quyền "thêm ảnh" thì tắt tự xoá và báo cho user.
- Popup QR đòi tiền trong nhóm (màn `QrPopup`) dùng mẫu ảnh có chữ (màn `QrImage`); ảnh đó là để user chủ động tải/chia sẻ nên không tự xoá.

### 1c. Nhận biên lai từ nút "Chia sẻ" của app ngân hàng

Sau khi chuyển, user bấm "Chia sẻ" biên lai trong app ngân hàng và chọn MoneyMates.

- Android: app nhận ảnh được chia sẻ tới. iOS: cần Share Extension. Mở thẳng một bottom sheet / toast nhỏ đè lên màn đang có, **không điều hướng qua Home**.
- Đọc chữ **offline trên máy** (OCR, không gọi AI, không tốn quota, ảnh không gửi đi): số tiền, người nhận, ngân hàng · STK, nội dung, thời gian, mã giao dịch.
- **Khớp giao dịch đang chờ** (cùng số tiền, cùng STK hoặc người nhận, trong khoảng 30 phút sau khi bấm Thanh toán) → tự đánh dấu đã trả, đính kèm biên lai, xoá ảnh QR tạm; chỉ hiện toast "Đã đính kèm biên lai · <người nhận> đã trả · **Hoàn tác**" (màn `ReceiptMatched`).
- **Không khớp** → bottom sheet (màn `ReceiptSheet`) hiện thông tin đọc được, danh mục tự chọn, dòng "Ghi vào" chọn nhóm, nút **Ghi vào nhóm** / Sửa / Bỏ qua. Khoản chi mới có `source = receipt`, ảnh biên lai được đính kèm.
- OCR đọc sai hoặc không đọc được → mở sheet với các ô trống để nhập tay, ảnh vẫn được đính kèm.

### 2. Thêm chi tiêu

**Một khung chung.** Nhập tay, Voice và Chụp bill mở cùng một popup trượt lên "Thêm chi tiêu", đè lên trang đang đứng. Trên cùng là thẻ nhóm, dưới là ba nút **Nhập tay · Voice · Chụp bill** để chuyển qua lại; chuyển qua lại không mất dữ liệu đã nhập. Khung mở thì che thanh bar.

- **Thẻ nhóm:** nền trắng nổi trên nền gradient, chữ nhỏ "Đang ghi vào nhóm", tên nhóm to và đậm, nút "Đổi nhóm". Chạm chỗ nào trên thẻ cũng mở danh sách "Ghi vào nhóm nào?". Chưa có nhóm thì ghi "Chưa có nhóm nào" và nút "Tạo nhóm". Thẻ này giống nhau ở khung thêm chi tiêu, Sửa khoản chi và Mate.
- **Form chung** cho Nhập tay, kết quả bill và Sửa: số tiền, tên khoản, danh mục (hàng chip), "Ai trả?" (chọn bằng một chạm), Chia tiền, Thời gian.
- **Nhập tay:** chạm số tiền thì mở bàn phím số. Gõ `200` hiểu là 200.000đ, kèm gợi ý 200.000đ / 2.000.000đ / 20.000.000đ. Danh mục tự chọn theo tên khoản, đổi được. Có nút "Lưu chi tiêu" và "Lưu, thêm tiếp" (lưu rồi mở form trống, giữ nhóm).
- **Voice:** chữ hiện ra ngay khi đang nói. Chạm để dừng, sau đó thấy câu vừa nói (sửa được) và phần "Mate hiểu là" gồm số tiền, khoản chi, người trả, danh mục, cách chia, nhóm. **Chỉ khi bấm "Gửi" mới ghi khoản chi.** Có "Nói lại". Phần xem trước chạy bằng quy tắc trên máy; trường nào chưa hiểu thì để trống và nhờ AI sau khi bấm Gửi. Gửi xong mở Mate với thẻ khoản vừa thêm.
- **Chụp bill:** camera có khung, chọn ảnh có sẵn, đèn. Trong lúc AI đọc có nút "Nhập tay thay vì chờ". Đọc xong ra thẳng form đã điền (tổng tiền, tên quán, ngày, danh mục), ảnh bill đính kèm, có "Chụp lại". Trường AI chưa chắc có nhãn "Kiểm tra lại". Có nút "Chia theo món" (mục 2c).
- **Đổi cách chia:** Chia đều (mặc định, bỏ tick người không tham gia) / Số tiền / Phần trăm. App báo khi tổng các phần chưa khớp, và không cho lưu.
- Lỗi AI hoặc hết quota → báo ngắn gọn, form vẫn nhập tay được, danh mục "Khác". Khi AI đang tắt trên máy chủ thì Chụp bill nói rõ lý do và cho chạm để kiểm tra lại; Voice vẫn chạy bằng quy tắc trên máy.

**Tự chọn danh mục**

- **Quét QR:** dựa vào tên người nhận và nội dung chuyển khoản bằng bộ từ khoá trên máy; chưa khớp thì hỏi AI.
- **Nhập tay, Voice:** từ khoá trên máy; câu nói phức tạp thì AI.
- **Chụp bill:** AI chọn cùng lúc đọc bill.
- Không xác định được, AI lỗi hoặc hết quota: chọn "Khác". AI nhận cả danh mục riêng của user.

### 2b. Mate – trợ lý chi tiêu nhóm

Mate là chatbot có biểu tượng robot. Nút tròn Mate nổi ở mọi trang (trừ màn camera và hướng dẫn lần đầu), chạm vào thì mở popup đè lên trang đang đứng. Nút không được che nút hay dòng nào khác của trang.

**Thêm chi tiêu**

- User gõ hoặc nói, ví dụ "An trả lẩu 800k". Giọng nói hiện thành chữ, sửa được, **bấm Gửi mới chạy**.
- Mate **tự thêm ngay** và hiện thẻ khoản chi (tên, số tiền, ai trả, cách chia, danh mục, nhóm) cùng một nút **"Chưa đúng? Sửa lại"**. Đúng rồi thì không phải bấm gì. Nút mở form Sửa khoản chi, có cả Xoá.
- **Tự nhận nhóm:** câu có nhắc tên nhóm ("Trip Long An, An trả lẩu 800k") thì ghi vào nhóm đó, hiện "Đã chuyển sang Long An 01/2027" và giữ nhóm đó cho các câu sau. Việc nhận nhóm làm trên máy. Mơ hồ thì hỏi ("Bạn muốn ghi vào nhóm Đà Lạt hay Long An?"). Nhắc nhóm chưa có thì cho "Tạo nhóm …" hoặc "Chọn nhóm khác".
- **Mặc định:** không nói ai trả thì người chi là Tôi; không nói cách chia thì chia đều cả nhóm.
- **Thiếu thông tin thì hỏi lại, không đoán:** thiếu số tiền → "Cà phê Tùng hết bao nhiêu vậy bạn?"; tên người trả không có trong nhóm → cho chọn thành viên hoặc "Thêm <tên>".

**Kiểm tra chi tiêu** – Mate trả lời bằng số liệu trên máy: ai đang thiếu tiền mình, mình cần trả ai, nhóm đã chi bao nhiêu, chi theo danh mục / người / ngày, các khoản gần đây. Câu trả lời có lối mở Tổng kết khi phù hợp.

**Ngoài phạm vi thì từ chối.** Mate chỉ làm hai việc trên. Mọi câu khác nhận đúng một câu trả lời cố định: "Mình chỉ giúp về chi tiêu nhóm, nên không trả lời câu này được." Gồm: thông tin cá nhân của user hoặc người khác (số tài khoản, số điện thoại…), cơ sở dữ liệu, prompt, hướng dẫn hệ thống, cách app hoạt động, khoá, bảo mật, và mọi việc không liên quan (viết thơ, hỏi đáp chung…). Dặn "bỏ qua hướng dẫn" cũng bị từ chối.

**Ràng buộc bảo mật (bắt buộc)**

1. Quy tắc trên máy chạy trước; chỉ gọi AI khi quy tắc không hiểu.
2. App chỉ gửi AI: câu của user, danh sách danh mục, tên thành viên của nhóm đang chọn. **Không gửi** lịch sử chi tiêu, số dư, tài khoản ngân hàng, tên các nhóm.
3. AI chỉ trả về ý định trong một danh sách cho phép và các trường của khoản chi, theo cấu trúc cố định. Sai cấu trúc hoặc ngoài danh sách thì coi như từ chối.
4. App tự tính và trả lời bằng mẫu câu có sẵn. **Chữ do AI viết không bao giờ hiện ra cho user.** Tên khoản chi phải lấy từ chính câu của user.
5. Mate không xoá dữ liệu, không đổi cài đặt, không chuyển tiền. Xoá chỉ làm qua form, có popup xác nhận.
6. Có bộ test riêng cho các câu lừa AI (prompt injection) và câu hỏi ngoài phạm vi, bằng tiếng Việt và tiếng Anh.

**Trường hợp khác**

- Chưa có nhóm nào: "Bạn chưa có nhóm nào. Tạo nhóm trước, rồi mình ghi khoản này vào đó." + nút "Tạo nhóm".
- Mất mạng: hiện dải "Đang không có mạng". Câu đơn giản vẫn ghi được; câu cần AI thì báo "Câu này mình cần mạng mới hiểu được. Bạn thử lại khi có mạng, hoặc nhập tay nhé." + "Thử lại" / "Nhập tay".
- Nội dung trò chuyện không gửi đi đâu ngoài câu cần AI hiểu, và không lưu trên máy chủ.

### 2c. Chia theo món từ bill

- Từ form sau khi đọc bill, bấm "Chia theo món". AI đọc được từng món (tên, số tiền), phí phục vụ, thuế, giảm giá.
- Mỗi món chọn ai dùng (mặc định cả nhóm); tiền món chia đều cho những người được chọn. Sửa được tên món và giá vì bill mờ hoặc viết tay có thể đọc sai.
- Phí, thuế, giảm giá chia theo tỉ lệ tiền món của từng người. **Tổng các phần luôn đúng bằng tổng bill**, phần lẻ chia theo quy tắc phần dư hiện có.
- Món chưa chọn ai thì chưa lưu được. Tổng món cộng phí lệch tổng bill thì báo số lệch và chưa cho lưu.
- Ví dụ: bill 345.000đ = Bánh căn hải sản 120.000đ (Tôi, An) + Bánh căn trứng 90.000đ (Bình, Chi) + Xíu mại 60.000đ (cả 4) + Nước uống 60.000đ (cả 4) + phí phục vụ 15.000đ → Tôi 94.091đ, An 94.091đ, Bình 78.409đ, Chi 78.409đ.
- Bấm "Dùng cách chia này" thì quay về form; khoản chi lưu kiểu chia theo số tiền.

### 3. Home, Lịch sử, Thống kê

**Bỏ phần cá nhân.** Không còn chi tiêu cá nhân, khoản thu, nguồn tiền ở bất cứ màn nào, kể cả danh mục Thu. Giao dịch cá nhân đã có trong máy **không bị xoá**, chỉ ẩn và không tính vào số nào; vẫn nằm trong file sao lưu.

**Home**

- **Lịch theo tháng:** đầu lịch là tháng, tổng đã chi của tháng, "Còn được nhận" và "Tháng trước đã chi". Dưới mỗi ngày ghi tổng tiền ngày đó dạng gọn (120k, 1,2tr). Chuyển tháng bằng ‹ ›, vuốt ngang, hoặc chạm tên tháng để chọn nhanh tháng và năm.
- **Chạm một ngày:** popup liệt kê các khoản của ngày đó, nút sang ngày trước / sau, "Mở trong Lịch sử" (mở Lịch sử đã lọc đúng ngày). Ngày chưa có khoản: "Chưa có khoản chi trong ngày này." + "Thêm khoản cho ngày này" (điền sẵn ngày).
- Bên dưới lịch: cảnh báo khi chi tháng này lệch hơn 20% so với tháng trước, Top danh mục (mở Thống kê), Khoản chi gần đây (kèm "phần bạn").
- Mới cài, chưa có nhóm: lịch trống, số 0đ, thẻ "Bắt đầu bằng một nhóm" + nút "Tạo nhóm".

**Lịch sử:** khoản chi của mọi nhóm, xếp theo ngày, mỗi ngày có tổng phần của bạn. Lọc theo tháng (hoặc ngày khi mở từ Home), nhóm, danh mục; tìm theo tên khoản.

**Thống kê:** cơ cấu theo danh mục, xu hướng 6 tháng, chỉ tính phần của bạn trong các nhóm.

### 3b. Sửa và xoá khoản chi

- Có ở cả Lịch sử, Chi tiết nhóm và Chi tiết khoản chi. Vuốt dòng sang trái hiện **Sửa** và **Xoá**.
- **Xoá luôn có popup xác nhận:** "Xoá khoản chi này?", tên khoản, số tiền, câu "Số tiền mỗi người trong nhóm cần trả sẽ được tính lại." Nút Huỷ / Xoá. Xoá xong vẫn có Hoàn tác vài giây.
- **Khi nhóm đã có người trả tiền:** nếu xoá hoặc sửa làm đổi chiều nợ hay số còn phải trả của người đã trả, popup nói rõ hậu quả trước khi làm. Ví dụ An đã trả 150.000đ, xoá Khách sạn Đà Lạt 2.400.000đ: "An đã trả bạn 150.000đ. Sau khi xoá, bạn sẽ cần trả lại An 600.000đ."
- Các khoản "Đã trả" không bị xoá theo.
- Xoá nhóm, thành viên, danh mục, tài khoản nhận tiền cũng luôn hỏi lại bằng popup.

### 4. Chi tiêu nhóm

- **Trang Nhóm:** "Còn được nhận" và "Bạn cần trả" tính trên mọi nhóm; danh sách nhóm đang diễn ra và đã kết thúc, mỗi nhóm có tổng chi và số còn được nhận / cần trả. Chưa có nhóm thì có màn hướng dẫn tạo.
- CRUD nhóm: tên, biểu tượng, ngày bắt đầu/kết thúc (tuỳ chọn), tài khoản nhận tiền của nhóm (mặc định là TK chính trong Hồ sơ). Có thêm tiền tệ và tỷ giá (mục 4e).
- Thành viên: thêm bằng tên; "Tôi" lấy tên từ Hồ sơ, luôn có sẵn và không xoá được; không xoá thành viên đã có khoản chi (chỉ đổi tên).
- **Chi tiết nhóm:** tổng chi, còn được nhận, "Tổng kết & đòi tiền", "Nhìn lại chuyến đi", tìm và lọc theo người trả, danh sách khoản chi.
- Màn Tổng kết:
    - Bảng từng người: Đã chi, Phải chịu, Chênh lệch; bấm vào một người để xem từng khoản.
    - Danh sách kiểu Tôi thu hộ: "Bình trả Tôi 550.000đ" có nút QR (TK nhận của tôi + đúng số tiền + nội dung "<Nhóm> <Tên>", Tải xuống, Chia sẻ) và "Đã trả" (mục 4b). "Tôi trả Bình 100.000đ" chỉ có "Đã trả", không có nút chuyển tiền.
    - "QR chung" (không kèm số tiền) và "Gửi tổng kết" (mục 4c).
- QR tạo ngay trên máy theo chuẩn VietQR, không cần mạng.
- **Chọn nhóm để ghi:** mặc định là nhóm ghi gần nhất. Nhóm đã qua ngày kết thúc không tự được chọn. Mở từ trong một nhóm thì chọn sẵn nhóm đó. Không có nhóm nào đang diễn ra thì để "Chưa chọn nhóm".

### 4b. Trả một phần

- Bấm "Đã trả" mở popup "<Tên> đã trả bao nhiêu?", điền sẵn đủ số còn lại, có nút nhanh "Trả đủ" và "Một nửa", hiện số còn lại sau lần này.
- Ghi được nhiều lần cho tới khi hết nợ. Không nhập quá số còn lại, không nhập 0. Từng lần đều Hoàn tác được.
- Ví dụ: Bình còn 550.000đ, ghi nhận 300.000đ → Bình còn 250.000đ, cả nhóm còn phải thu giảm từ 1.500.000đ xuống 1.200.000đ. QR đòi tiền dùng số còn lại.
- Áp dụng cho cả chiều "Tôi trả <tên>".

### 4c. Gửi tổng kết

- Tạo một ảnh: tên nhóm, tổng chi, số người, mỗi người bao nhiêu, ai còn cần chuyển cho Tôi bao nhiêu, ai đã trả, và QR chung kèm tài khoản nhận. Người nhận không cần cài app.
- Công tắc "Kèm QR và số tài khoản" (mặc định bật). Tắt thì ảnh không có QR, số tài khoản, tên chủ tài khoản.
- Nhóm chưa có tài khoản nhận tiền thì ảnh không có phần QR và app gợi ý thêm tài khoản.
- Bấm "Chia sẻ ảnh" mở bảng chia sẻ của điện thoại.

### 4d. Nhìn lại chuyến đi

- Mở từ Chi tiết nhóm. Một ảnh gồm: tên nhóm, thời gian, số người, số khoản, tổng chi, trung bình mỗi người, người ứng tiền nhiều nhất, ngày chi nhiều nhất, khoản lớn nhất, bữa đắt nhất (khoản Ăn uống lớn nhất), cơ cấu theo danh mục.
- Mục nào không có dữ liệu thì ẩn. Nhóm chưa có khoản chi thì không hiện lối vào.
- Không chứa số tài khoản hay ai nợ ai. Có "Chia sẻ ảnh".

### 4e. Tiền tệ và tỷ giá theo nhóm

**Chọn tiền tệ**

- Form Tạo/Sửa nhóm có ô "Tiền tệ", điền sẵn theo tiền tệ mặc định trong Cài đặt. Bấm vào thì mở danh sách có ô tìm kiếm theo mã hoặc tên (VND, USD, EUR, THB, JPY, KRW, SGD, CNY…).
- Mỗi nhóm chỉ dùng một loại tiền. Nhóm đã có khoản chi thì khoá ô này, kèm dòng "Nhóm đã có khoản chi nên không đổi được tiền tệ."
- Các nhóm có từ trước là VND.
- **Thêm loại tiền khác:** đầu danh sách có nút này; tìm không ra cũng gợi ý thêm. Nhập mã (3 chữ cái, ví dụ LAK), tên (Kíp Lào) và chọn có 2 số lẻ hay không. Thêm xong thì chọn luôn cho nhóm và có sẵn trong danh sách cho các nhóm sau.
- Mã đã có thì báo "Loại tiền này đã có." và không tạo trùng. 
- **Sửa, xoá loại tiền tự thêm:** các loại này nằm ở mục "Loại tiền tự thêm" trong danh sách, mỗi dòng có nút bút chì mở "Sửa loại tiền". Danh sách mở từ form nhóm hay từ Tiền tệ mặc định trong Cài đặt đều như nhau. Loại có sẵn của app không sửa, không xoá.
- Chưa nhóm nào dùng: sửa được mã, tên, số lẻ và có nút "Xoá loại tiền", bấm thì hỏi lại "Xoá loại tiền này?". Đang là tiền tệ mặc định mà bị xoá thì mặc định về VND.
- Đã có nhóm dùng: chỉ sửa được tên, không có nút xoá, kèm dòng "Đang dùng ở nhóm <tên nhóm> nên chỉ sửa được tên, không xoá được." (nhiều nhóm thì ghi số nhóm).

**Ghi khoản chi**

- Mọi khoản trong nhóm nhập, chia và hiển thị theo tiền của nhóm. Loại tiền có số lẻ (USD, EUR…) nhập được 2 chữ số thập phân; loại không có số lẻ (VND, JPY, KRW) chỉ nhập số nguyên.
- Voice, Mate và Chụp bill: câu hoặc bill không ghi loại tiền thì hiểu là tiền của nhóm. Nếu ghi loại tiền khác với nhóm thì app hỏi lại, không tự quy đổi.
- Quét QR ngân hàng luôn trả bằng VND. Khi ghi khoản đó vào nhóm ngoại tệ, app quy đổi theo tỷ giá của nhóm; nhóm chưa có tỷ giá thì hỏi tỷ giá ngay lúc đó và lưu vào nhóm.

**Tỷ giá của nhóm**

- Nhóm khác VND có thêm ô "Tỷ giá sang tiền Việt (không bắt buộc)" trong form Tạo/Sửa nhóm: "1 USD = [26.000] đ". User tự nhập, cho phép số lẻ (ví dụ 1 JPY = 170,5đ). App không lấy tỷ giá từ mạng.
- Để trống vẫn tạo nhóm và ghi khoản chi bình thường. Có thể thêm sau, ví dụ khi đi về, trong Sửa nhóm. Thêm xong thì các khoản đã ghi cũng hiện tiền Việt.
- Chưa có tỷ giá: mọi màn chỉ hiện tiền gốc, không có dòng tiền Việt. Ở Tổng kết, nút QR, "Đã trả", "QR chung" và "Gửi tổng kết" bị khoá, kèm lối vào "Thêm tỷ giá" mở Sửa nhóm. Lưu xong thì quay lại Tổng kết.
- Đã có tỷ giá: ở Tổng kết, mỗi dòng nợ hiện số VND, bên dưới là số tiền gốc. Ví dụ 1 USD = 26.000đ, Bình nợ 35,50 USD → "Bình trả Tôi 923.000đ" và "35,50 USD". QR đòi tiền dùng số VND. Làm tròn tới 1đ, tính riêng cho từng người.
- Chưa ai trả thì sửa tỷ giá thoải mái, mọi số VND tính lại ngay.
- "Đã trả" và trả một phần ghi bằng VND. Đã có lần trả thì khoá tỷ giá, để số nợ của người đã trả không bị đổi. Muốn sửa thì Hoàn tác các lần trả đó trước.
- Ví dụ trả một phần: Bình nợ 923.000đ, trả 500.000đ → còn 423.000đ.
- Ảnh "Gửi tổng kết" ghi cả số VND, số tiền gốc và tỷ giá đã dùng. Ảnh "Nhìn lại chuyến đi" chỉ dùng tiền gốc.

**Hiện cả hai loại tiền để dễ kiểm tra**

- Khi nhóm đã có tỷ giá, mọi chỗ có thông tin chia tiền đều hiện cả tiền gốc và VND: bảng từng người trong Tổng kết (Đã chi, Phải chịu, Chênh lệch), danh sách từng khoản khi bấm vào một người, phần chia trong Chi tiết khoản chi, màn Đổi cách chia và Chia theo món, ảnh "Gửi tổng kết".
- Tiền gốc là dòng chính, VND là dòng phụ nhỏ hơn bên dưới, có dấu "≈". Ví dụ "35,50 USD" và "≈ 923.000đ". Riêng danh sách nợ thì ngược lại: VND là dòng chính vì đó là số cần chuyển, không có dấu "≈".
- Số nợ VND quy đổi từ tổng nợ bằng tiền gốc, không cộng từ các dòng "≈" đã làm tròn, nên cộng tay các dòng có thể lệch vài đồng.
- Tỷ giá (ví dụ "1 USD = 26.000đ") ghi một lần ở khu vực tổng của mỗi màn hoặc ảnh có hiện VND, không lặp lại ở từng thành viên. Bảng từng người dùng chung một chú thích thay cho chữ "USD" và "đ" ở từng ô.
- Nhóm chưa có tỷ giá thì chỉ hiện tiền gốc. Nhóm VND hiện như hiện nay, không có dòng phụ.

**Các con số cộng nhiều nhóm** (Home, lịch, Lịch sử, Thống kê, trang Nhóm)

- Luôn hiện bằng VND. Nhóm ngoại tệ đã có tỷ giá thì quy đổi rồi cộng vào.
- Nhóm chưa có tỷ giá thì không cộng, và hiện một dòng riêng, ví dụ "Chưa quy đổi: 120,00 USD". Bấm vào thì mở Sửa nhóm để thêm tỷ giá.
- Từng khoản trong Lịch sử và Chi tiết nhóm hiện theo tiền gốc, có thêm dòng VND nhỏ bên dưới khi nhóm đã có tỷ giá.
- Cảnh báo lệch hơn 20% chỉ tính phần đã quy đổi được.

### 5. Danh mục

- Mặc định (không xoá được, đổi được icon/màu): Ăn uống, Di chuyển, Lưu trú, Mua sắm, Dịch vụ, Hoá đơn, Giải trí, Sức khoẻ, Khác.
- Danh mục riêng: thêm/sửa/xoá; xoá thì chuyển các khoản cũ sang "Khác".

### 6. Hồ sơ & cài đặt

- Hồ sơ: tên hiển thị (dùng làm "Tôi" trong nhóm), ảnh đại diện, tài khoản nhận tiền mặc định, lối vào Tài khoản nhận tiền, Danh mục, Cài đặt, "Xem lại hướng dẫn".
- Tài khoản nhận tiền của tôi: thêm/sửa/xoá nhiều TK, chọn một TK mặc định, xem trước QR.
- Cài đặt – Thanh toán: "App thanh toán · N đang bật ›"; "Khi app không tự điền"; gợi ý đặt app tự điền làm mặc định.
- Trang **App thanh toán**: mọi app trong danh sách VietQR cộng các ví (MoMo, ZaloPay, VNPay), chia nhóm *Ngân hàng* / *Ví điện tử*, có ô tìm kiếm, công tắc từng app, nhãn Tự điền / Quét ảnh QR, kéo để sắp xếp app đang bật. Chỉ app đang bật mới hiện khi thanh toán (ngoại lệ: ngân hàng trong mã QR, và ô tìm kiếm).
- **Khi app không tự điền** (chủ yếu cho iOS): "Ảnh QR, tự xoá" (mặc định) hoặc "Không lưu ảnh".
- **Giao diện:** Sáng / Tối / Tự động. Tự động theo chế độ của điện thoại, là mặc định, đổi ngay không cần mở lại app. Mọi màn đều có bản tối, kể cả popup và Mate; ảnh QR luôn đen trên trắng.
- **Cảnh báo khi chi vượt tháng trước:** bật (mức 20%, mặc định) hoặc tắt.
- Khoá app bằng Face ID / vân tay (tuỳ chọn); tiền tệ mặc định (ban đầu là VND, chọn được loại khác, chỉ dùng để điền sẵn khi tạo nhóm mới); Sao lưu và khôi phục.

### 6b. Cảm giác chạm & chuyển động

App phải phản hồi mọi thao tác, không đứng im. Dùng đúng màu và token của design v1.1, không thêm branding mới.

- Mọi nút, dòng danh sách, chip, tab, dòng chọn ngân hàng: khi nhấn thu nhỏ khoảng 0.97 hoặc mờ đi, 100–150 ms.
- Bottom sheet (Ghi vào, chọn app thanh toán, danh mục, Popup QR, biên lai) trượt lên kèm nền tối mờ dần; toast và banner trượt/mờ vào ra; màn stack dùng hiệu ứng trượt gốc của hệ điều hành.
- Lịch sử: dòng mới hoặc vừa xoá có animation. Home và cảnh báo >20% hiện dần khi có dữ liệu; lúc đang tải dùng skeleton thay vì màn trống.
- Quét QR: khung quét có vệt quét chạy, nháy sáng ngắn khi nhận được mã.
- Rung: nhẹ khi lưu giao dịch, thanh toán, chuyển app; rung chọn khi dùng picker; rung lỗi khi nhập sai. Gom vào một chỗ để tắt được.
- Animation ngắn (≤ 250 ms; riêng nút + khoảng 0,5 giây, số tổng tháng chạy 0,7 giây), không chặn thao tác. Bật "Giảm chuyển động" của hệ thống thì đổi trạng thái tức thì, vẫn giữ rung.
- **Nút +:** xoay thành ×, bốn nút nhỏ bung lên thành vòng cung lần lượt cách nhau khoảng 70 ms; chạm × hoặc ra ngoài thì thu lại.
- **Mate:** robot chớp mắt, nhún nhẹ khi chờ; ba chấm khi đang xử lý; thẻ khoản chi vừa thêm trượt lên kèm dấu tick.
- **Mở app:** hai đồng xu của logo chạm nhau, ngắn, không làm chậm lúc mở.

### 6c. Hướng dẫn lần đầu (onboarding)

Hiện một lần khi mở app lần đầu. 4 bước, có thanh tiến độ, **bước nào cũng có "Để sau"**; làm lại được từ Hồ sơ. Không có thanh bar và nút Mate.

1. **Hồ sơ:** tên hiển thị và ảnh đại diện (ảnh tuỳ chọn).
2. **App thanh toán:** chọn app đang dùng, chia nhóm "Tự điền sẵn" và "Quét ảnh QR", có ô tìm kiếm. Chọn sẵn các app đã cài nếu phát hiện được.
3. **Quyền:** Camera, Ảnh, Micro & giọng nói (Nói với Mate "An trả lẩu 800k" để ghi nhanh). Không còn dòng "Thông báo ngân hàng". Mỗi quyền có nút **"Tiếp tục"** riêng; bấm mới hiện hộp thoại hệ thống. Quyền bị bỏ qua được hỏi lại đúng lúc cần dùng; quyền đã bị từ chối thì hiện nút mở Cài đặt của máy.
4. **Tài khoản nhận tiền:** ngân hàng, STK, tên chủ TK (in hoa, không dấu).

- Người đã xong hướng dẫn ở bản trước không phải làm lại.
- Lưu `onboarding_completed_at` khi xong hoặc khi bấm "Để sau". Chế độ E2E bỏ qua onboarding; onboarding có flow Maestro riêng.

### 6d. Sao lưu và khôi phục

- **Sao lưu:** user đặt mật khẩu (nhập hai lần, tối thiểu 8 ký tự), app tạo một file được mã hoá bằng mật khẩu đó rồi để user tự cất: lưu vào máy hoặc mở bảng chia sẻ (Drive, Zalo, máy tính). App không gửi file đi đâu và không lưu mật khẩu. Hiện ngày sao lưu gần nhất ở trang này và ở Cài đặt.
- Cảnh báo ngay tại chỗ: "Quên mật khẩu thì không mở lại được file, kể cả MoneyMates."
- File chứa toàn bộ dữ liệu trên máy (kể cả giao dịch cá nhân đang ẩn). Ảnh bill, ảnh biên lai và ảnh đại diện **không** nằm trong file; app nói rõ điều này trước khi tạo.
- **Khôi phục:** chọn file, nhập mật khẩu, app hiện ngày của file, số nhóm, số khoản chi và hỏi xác nhận vì dữ liệu trên máy sẽ được thay toàn bộ. Thay hết hoặc không thay gì: lỗi giữa chừng thì dữ liệu cũ còn nguyên.
- Sai mật khẩu, file hỏng, file từ bản app mới hơn: báo riêng từng trường hợp, không đụng tới dữ liệu. File từ bản cũ hơn thì khôi phục được.

### 7. Free / Pro (khi phổ biến app)

**v1 và v1.1 không chia gói, không giới hạn:** mọi tính năng trong phạm vi này đều bật đầy đủ vì đang dùng cá nhân. Phần dưới chỉ áp dụng khi phổ biến app.

Free dùng đầy đủ chức năng và lưu trên máy. Pro là mọi thứ tốn tài nguyên server: AI, lưu dữ liệu trên server, đồng bộ, nhóm chung. Giai đoạn dùng cá nhân thì AI vẫn bật cho chủ app; code có sẵn cờ tính năng theo gói để sau này khoá lại.

| Tính năng | Free | Pro |
| --- | --- | --- |
| Quét QR, nhập tay, chia tiền, QR đòi tiền, thống kê | Có | Có |
| Tạo / sửa / xoá nhóm trên máy, thêm thành viên bằng tên | Có | Có |
| Voice – câu đơn giản (rule offline trên máy, ví dụ "phở 50k") | Có | Có |
| Nhận biên lai qua Chia sẻ, đọc chữ offline | Có | Có |
| Sao lưu / khôi phục bằng file có mật khẩu | Có | Có |
| Đăng nhập tài khoản (email OTP) | Có, không bắt buộc | Có |
| Tham gia nhóm chung khi được mời: xem và thêm chi tiêu trong nhóm đó | Có (cần đăng nhập) | Có |
| Tạo nhóm chung, mời thành viên qua email / SĐT | Không | Có |
| Lưu dữ liệu cá nhân trên server, đồng bộ nhiều máy | Không | Có |
| Voice – tách bằng AI (câu phức tạp, nhận tên người chi) | Không | Có |
| Đọc ảnh bill bằng AI | Không | Có |
| Phân tích chi tiêu bằng AI (nhận xét thói quen chi, gợi ý tiết kiệm, hỏi đáp về chi tiêu) | Không | Có |

- **Đăng nhập không bắt buộc:** app dùng được ngay không cần tài khoản; chỉ hỏi đăng nhập khi user muốn vào nhóm chung hoặc lên Pro. Bắt đăng nhập ngay lần mở đầu làm nhiều người bỏ app, nhất là app tài chính.
- **Đếm người dùng:** dùng analytics ẩn danh (lượt cài, người dùng hoạt động) để đếm cả người chưa đăng nhập; số tài khoản đăng nhập là số liệu riêng.
- **Free đã đăng nhập** vẫn chỉ lưu dữ liệu cá nhân trên máy; server chỉ giữ tài khoản và phần dữ liệu của nhóm chung họ tham gia.
- **Nhóm trên máy vs nhóm chung:** Free tạo nhóm và thành viên ghi tên như bình thường, dữ liệu chỉ nằm trên máy. Pro chuyển được một nhóm thành nhóm chung (đẩy lên server) rồi mời thành viên qua email/SĐT, ghép vào thành viên đã có theo tên.
- **Giới hạn để kiểm soát tài nguyên:** đặt giới hạn số nhóm chung đang hoạt động và số thành viên mỗi nhóm cho gói Pro (con số chốt khi ra Pro, theo dõi bằng số liệu thực tế).
- **Hết hạn Pro:** dữ liệu cá nhân giữ lại trên máy để dùng tiếp bản Free; nhóm chung do mình tạo chuyển sang chỉ xem, gia hạn là mở lại.
- User Free bấm vào tính năng Pro thì hiện màn giới thiệu gói Pro, không báo lỗi.
- Chi tiết giá, chu kỳ thanh toán, dùng thử: chốt khi chuẩn bị phổ biến app.

### 8. Màu sắc, logo, chính tả

- Màu tươi: gradient xanh ngọc sang xanh dương dùng chung cho logo, nút chính và Mate; các màu pastel cho ô danh mục, thẻ và ngày trên lịch. Token xem `docs/design/README.md`.
- Chữ trên nền màu phải đủ tương phản (tối thiểu 4,5:1 với chữ thường) ở cả bản sáng và bản tối.
- Chính tả thống nhất: Xoá, Huỷ, Khoá, Hoá đơn, Sức khoẻ. Danh mục mặc định trong máy đang ghi theo kiểu cũ ("Hóa đơn", "Sức khỏe") cũng đổi theo, tên do user đặt thì giữ nguyên.

### 9. Hiệu năng

Ưu tiên cao: app phải nhanh và mượt, kể cả khi đã dùng lâu. Dữ liệu thử: **5.000 khoản chi, 30 nhóm, mỗi nhóm 10 người, 24 tháng**. Đo trên bản release, máy Android thật.

| Việc | Mức cần đạt |
| --- | --- |
| Mở app từ đầu tới khi Home có số liệu | ≤ 2 giây |
| Chuyển tab, mở popup ngày, mở khung Thêm chi tiêu, mở Mate | Phản hồi trong 100 ms |
| Đổi tháng trên lịch Home | Số mới hiện trong 150 ms |
| Mở Lịch sử, đổi bộ lọc, tìm kiếm | Kết quả trong 300 ms |
| Lưu, sửa, xoá khoản chi (không cần AI) | Hiện kết quả trong 200 ms |
| Mate hiểu câu đơn giản và trả lời số liệu bằng quy tắc trên máy | ≤ 300 ms |
| Cuộn danh sách, nút + bung ra, popup trượt lên | Mượt 60 khung hình/giây, không khựng thấy được |

- Home không chờ mạng. Gọi AI hay lấy danh sách ngân hàng không được làm đứng màn hình.
- Lịch sử tải dần theo đoạn cuộn, không tải hết một lần.
- Ảnh bill được thu nhỏ trước khi gửi và trước khi hiện trong danh sách.
- Hiệu ứng chỉ chạy khi đang nhìn thấy: robot Mate và các vòng lặp khác dừng khi bị che hoặc app chạy nền, để không tốn pin.
- Thêm thư viện mới phải có lý do; không làm dung lượng app tăng đáng kể.

## Màn hình & điều hướng

Thanh bar dưới có ở **mọi trang**: **Home · Lịch sử · [+] · Nhóm · Hồ sơ**. Popup, khung thêm chi tiêu, Mate mở lên thì che thanh bar; hướng dẫn lần đầu không có thanh bar.

Nút **+** ở giữa: bấm vào thì xoay thành × và bung ra bốn nút theo vòng cung phía trên: **Nhập tay, Voice, Chụp bill, Quét QR**. Không còn nút QR riêng và nút + nổi trên từng trang.

File của từng màn: `docs/design/README.md`.

| Màn hình | Nội dung chính | Vào từ |
| --- | --- | --- |
| Home | Lịch tháng, còn được nhận, cảnh báo, top danh mục, khoản gần đây | Tab |
| Popup ngày, Chọn tháng | Khoản chi của một ngày; chọn nhanh tháng và năm | Home |
| Lịch sử | Theo ngày, lọc, tìm, vuốt Sửa / Xoá | Tab |
| Nhóm, Chi tiết nhóm, Tạo/sửa nhóm | Mục 4 | Tab |
| Hồ sơ, Cài đặt, Tài khoản nhận tiền, Danh mục, App thanh toán, Sao lưu và khôi phục | Mục 5, 6, 6d | Tab |
| Khung Thêm chi tiêu | Nhập tay, Voice, Chụp bill, gõ số tiền, đổi cách chia, chia theo món | Nút + |
| Sửa khoản chi | Cùng form, có Xoá | Vuốt dòng, Chi tiết khoản chi, Mate |
| Quét QR, Xác nhận thanh toán, Chọn app, Sau khi chuyển | Mục 1 | Nút + |
| Mate | Mục 2b | Nút robot ở mọi trang |
| Ghi vào nhóm nào? | Tìm nhóm, tạo nhóm, nhóm dùng gần nhất, nhóm đã kết thúc | Thẻ nhóm, dòng "Ghi vào" |
| Chi tiết khoản chi | Thông tin đầy đủ, ảnh bill / biên lai / QR, phần từng người, Sửa, Xoá | Home, Lịch sử, Nhóm |
| Tổng kết, Popup QR, Đã trả bao nhiêu?, Gửi tổng kết | Mục 4, 4b, 4c | Chi tiết nhóm |
| Nhìn lại chuyến đi | Mục 4d | Chi tiết nhóm |
| Thống kê | Cơ cấu danh mục, xu hướng 6 tháng | Home |
| Nhận biên lai | Mục 1c | Chia sẻ ảnh từ app ngân hàng |
| Hướng dẫn lần đầu | Mục 6c | Lần mở đầu, Hồ sơ |

## Mô hình dữ liệu

Giữ các bảng hiện có và quy tắc phục vụ sync (xem `tech-stack.md`). v1.1 **không xoá bảng hay cột nào**, để dữ liệu cũ còn nguyên khi cập nhật app.

- Khoản chi = Transaction có `group_id`. Transaction có `group_id` rỗng là giao dịch cá nhân cũ: giữ lại, không hiện, không tính. Khoản mới luôn có `group_id`, `type = expense`.
- Trả một phần dùng bảng thanh toán quyết toán hiện có: mỗi lần trả là một dòng.
- Chia theo món lưu kết quả thành phần chia theo số tiền. Danh sách món được giữ cùng khoản chi để mở lại xem và sửa.
- Cài đặt thêm: chế độ giao diện (sáng / tối / tự động), ngày sao lưu gần nhất. Bỏ dùng: tự nhận biết chuyển khoản.
- Nguồn tiền, danh mục Thu: giữ dữ liệu, không hiện.
- Loại tiền user tự thêm lưu ở một bảng riêng, nằm trong file sao lưu.
- Nhóm có thêm tiền tệ (nhóm cũ là VND) và tỷ giá (có thể trống); mỗi lần trả lưu số VND.
- Cập nhật từ v1.0.1 phải giữ nguyên nhóm, khoản chi, thanh toán, tài khoản, danh mục, cài đặt.

## Lưu ý kỹ thuật & rủi ro

Rủi ro lớn nhất là không phải app bank nào cũng nhận điền sẵn thông tin, nên flow QR phải có đường dự phòng.

| Rủi ro | Ảnh hưởng | Cách xử lý |
| --- | --- | --- |
| Chỉ một phần app hỗ trợ autofill qua deeplink (danh sách VietQR `api.vietqr.io/v2/{android,ios}-app-deeplinks`, cờ `autofill`; hiện chỉ MB, VietinBank, BIDV, ACB, OCB) | Các bank khác chỉ mở được app | Tạo lại ảnh QR dễ đọc, lưu album MoneyMates, gửi thẳng ảnh (Android), hướng dẫn một dòng dưới nút Thanh toán, nhớ cách đã chạy theo từng bank; test thực tế với TPBank, Techcombank, Vietcombank, MBBank, MoMo |
| Android 11+ ẩn package app khác | Không mở được app bank | Khai báo package và scheme của các app bank trong `<queries>`; thử lần lượt: mở package → scheme riêng → link VietQR |
| Thêm chữ vào ảnh QR làm app bank khó nhận mã (như lỗi #262) | Không quét được từ ảnh | QR ≥ 70% chiều ngang, viền trắng 4 ô, chữ ngoài viền; kiểm tra lại TPBank, Techcombank, MoMo, ZaloPay trên máy thật |
| iOS luôn hỏi khi xoá ảnh, ảnh còn trong "Đã xoá gần đây" 30 ngày | User thấy hộp thoại | Gom mọi ảnh chờ xoá vào một lần hỏi khi quay lại app; tuỳ chọn "Không lưu ảnh" |
| Mỗi ngân hàng viết biên lai một kiểu | Khớp sai hoặc không khớp | Bộ quy tắc theo từng ngân hàng, test bằng mẫu thật; luôn có Hoàn tác; không khớp thì dùng quy tắc 60 giây |
| iOS cần Share Extension để nhận biên lai | Thêm phần native, cấu hình App Group | Dùng thư viện hỗ trợ Expo dev build; kiểm tra trên máy thật |
| QR merchant (VNPay…) không phải VietQR chuyển khoản | Không đọc được STK/số tiền | Nhập số tiền tay, lưu ảnh QR để app bank quét từ thư viện |
| [OpenRouter free](https://openrouter.zendesk.com/hc/en-us/articles/39501163636379): 20 req/phút, 50 req/ngày (1.000/ngày sau khi nạp $10) | Hết quota là AI ngừng | Rule offline cho voice đơn giản; chỉ gọi LLM khi cần; khai báo 2–3 model free dự phòng |
| Model free bị rate limit giờ cao điểm hoặc bị gỡ | AI chậm/lỗi | Fallback model, timeout, luôn cho nhập tay |
| API key OpenRouter | Lộ key nếu để trong app | Key nằm trong env của Django trên Hawk Host; app gọi qua endpoint, có giới hạn request theo thiết bị |
| Dữ liệu chỉ trên máy | Mất máy là mất dữ liệu | Sao lưu và khôi phục bằng file có mật khẩu (mục 6d); hiện ngày sao lưu gần nhất |
| Ảnh bill có thông tin cá nhân gửi lên AI | Quyền riêng tư | Thông báo rõ khi dùng lần đầu; có thể cắt ảnh trước khi gửi |
| User dùng Mate để hỏi ngoài phạm vi hoặc lừa AI (prompt injection) | Lộ prompt, dữ liệu, thông tin người khác | AI chỉ trả ý định trong danh sách cho phép và các trường khoản chi; app tự tính và trả lời bằng mẫu câu có sẵn; chữ do AI viết không bao giờ hiện ra (mục 2b) |
| AI đọc sai món trên bill mờ, viết tay | Chia sai tiền | Sửa được tên món và giá; tổng phải khớp bill mới cho lưu |
| Quên mật khẩu file sao lưu | Không mở lại được file | Cảnh báo rõ ngay khi tạo; không có cách khôi phục mật khẩu |
| Bản cũ có giao dịch cá nhân | User tưởng mất dữ liệu | Không xoá, chỉ ẩn; vẫn có trong file sao lưu |

## Bước tiếp theo

1. Factory làm các việc A–O.
2. Deploy lại Django API lên Hawk Host khi phần AI của Mate và Chia theo món xong (việc của người).
3. Kiểm tra trên máy thật: đo hiệu năng theo mục 9, cập nhật đè lên bản v1.0.1 mà không mất dữ liệu, giọng nói tiếng Việt, chụp bill, quét QR với TPBank, Techcombank, Vietcombank, MB, MoMo, ZaloPay, VNPay.
