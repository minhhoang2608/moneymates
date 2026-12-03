# MoneyMates – design references

These files are exported from the claude.ai design canvases, so agents can use the real markup and CSS:

- UI mockup (19 screens + 3 state boards + 10 v1.0.1 boards): <https://claude.ai/artifact/PxFxv62jrWscb7hbTVEAUu>
- Logo (direction A "Hai đồng xu", chosen): <https://claude.ai/artifact/2m2qR4FeFweAJzbk9sTkUr>

The design source of truth stays on the canvas. Re-export when it changes.

## How to read the screen files

Each `screens/<Name>.dc.html` is one phone screen (390 × 844 px), written as plain HTML with **inline CSS** inside `<x-dc>…</x-dc>`. You can ignore the `support.js` line and the `<script type="text/x-dc">` block: they are canvas plumbing. Links between files (`href="Stats.dc.html"`) show the navigation. `screens/canvas.json` holds the screen titles and layout.

Agents implement these screens in React Native (`apps/mobile`) and translate the inline CSS to `StyleSheet` / theme tokens. They are visual references, not code to copy. Text in the mockup is sample data. Real data comes from the app. UI strings are Vietnamese, as shown.

| # | Screen (plan) | File |
| --- | --- | --- |
| 01 | Tổng quan | `screens/Main.dc.html` |
| 02 | Quét QR | `screens/Scan.dc.html` |
| 03 | Xác nhận thanh toán | `screens/PayConfirm.dc.html` |
| 04 | Nhập giao dịch | `screens/AddTxn.dc.html` |
| 05 | Voice | `screens/Voice.dc.html` |
| 06 | Chụp bill | `screens/BillScan.dc.html` |
| 07 | Lịch sử | `screens/History.dc.html` |
| 08 | Chi tiết giao dịch | `screens/TxnDetail.dc.html` |
| 09 | Danh sách nhóm | `screens/Groups.dc.html` |
| 10 | Chi tiết nhóm | `screens/GroupDetail.dc.html` |
| 11 | Tạo/sửa nhóm | `screens/GroupEdit.dc.html` |
| 12 | Tổng kết nhóm | `screens/GroupSummary.dc.html` |
| 13 | Popup QR | `screens/QrPopup.dc.html` |
| 14 | Thống kê | `screens/Stats.dc.html` |
| 15 | Hồ sơ | `screens/Profile.dc.html` |
| 16 | Tài khoản nhận tiền | `screens/BankAccounts.dc.html` |
| 17 | Danh mục | `screens/Categories.dc.html` |
| 18 | Cài đặt | `screens/Settings.dc.html` |
| 19 | Chọn nơi ghi | `screens/TargetPicker.dc.html` |
| 03b | Chọn app thanh toán (sheet từ "Đổi ›" ở màn 03) | `screens/PayAppPicker.dc.html` |
| 03c | Sau khi chuyển (banner "Đã lưu · Hoàn tác", "Mở lại <bank>") | `screens/HandoffReturn.dc.html` |
| 05b | Voice – 4 trạng thái mic (chờ, đang nghe, đang xử lý, xong) | `screens/VoiceStates.dc.html` |

Boards 03b, 03c and 05b were added for #209 (pay through any bank app) and #265 (touch feedback and motion). The motion rules (pressed scale 0.97 for 100–150 ms, sheets ≤ 250 ms with backdrop fade, scan-frame sweep and detection flash, haptics, "reduce motion") are a note on the canvas, repeated here:

- Every pressable shows a pressed state (scale 0.97 or opacity, 100–150 ms).
- Bottom sheets and popups slide up with a backdrop fade (≤ 250 ms); toasts and banners slide and fade in and out; stack screens use the native slide.
- History rows animate in and out; the overview and the > 20% alert fade in; loading uses skeletons.
- Scan screen: a sweep line in the frame while looking, a short flash on detection.
- Haptics: light impact on save, pay and hand-off; selection on pickers; error on validation.
- "Reduce motion" makes every change instant but keeps haptics.

Bank picker badges: "Tự điền" (VietQR autofill: MB Bank, VietinBank, BIDV, ACB, OCB) or "Quét ảnh QR" (all other apps). The picker has a search field and lists recent/preferred apps first, then the scanned bank's app, then the rest.

### v1.0.1 boards

| # | Screen | File |
| --- | --- | --- |
| 20 | Onboarding 1 – Hồ sơ (tên + ảnh) | `screens/OnbProfile.dc.html` |
| 21 | Onboarding 2 – App thanh toán | `screens/OnbApps.dc.html` |
| 22 | Onboarding 3 – Quyền | `screens/OnbPermissions.dc.html` |
| 23 | Onboarding 4 – Tài khoản nhận tiền | `screens/OnbReceiveAccount.dc.html` |
| 24 | App thanh toán (ẩn/hiện, sắp xếp) | `screens/PaymentApps.dc.html` |
| 25 | Tự nhận biết chuyển khoản (Android, quyền đọc thông báo) | `screens/NotifAccess.dc.html` |
| 26 | Nhận biên lai – không khớp giao dịch nào (bottom sheet) | `screens/ReceiptSheet.dc.html` |
| 26b | Nhận biên lai – khớp giao dịch đang chờ (toast + Hoàn tác) | `screens/ReceiptMatched.dc.html` |
| 27 | Ảnh QR có chữ (PNG 600 × 900, Popup QR nhóm) | `screens/QrImage.dc.html` |

Updated for v1.0.1 (fewest taps):

- `PayConfirm.dc.html` (03): the app is preselected (last app used with that bank, else the scanned bank's app) and shown as one row with "Đổi ›", which opens the sheet 03b. The how-to for non-autofill banks is one line under the pay button. The one-time coach sheet is gone.
- `HandoffReturn.dc.html` (03c): no "Đã thanh toán xong chưa?" question. A payment counts as paid when the user returns after 60 seconds or more, when a bank notification matches (Android, opt-in) or when a receipt matches. The banner offers "Hoàn tác" and "Mở lại <bank>" and hides itself.
- A matching receipt is recorded automatically with a toast (26b); the sheet (26) appears only when nothing matches.
- `Settings.dc.html` (18): the payment app list moved to its own page (24); new rows "Khi app không tự điền" and "Tự nhận biết chuyển khoản".

Onboarding rules:

- Shown once on first launch (`onboarding_completed_at`); re-runnable from Hồ sơ. Every step has "Để sau". E2E mode skips onboarding.
- Step 3: each permission has its own "Tiếp tục" button that opens the system prompt (Apple: no "Cho phép" on a pre-prompt screen). Skipped permissions are asked again when first needed.
- iOS photo permission must be read/write ("Ảnh đã chọn" is enough) so the app can delete its QR images. The "Thông báo ngân hàng" row is Android only.

### Quick add boards (#437)

| # | Screen | File |
| --- | --- | --- |
| 04b | Nhập giao dịch – mở từ Voice, danh mục chọn sẵn | `screens/AddTxnVoice.dc.html` |
| 04c | Bỏ nội dung đã nhập? (đổi chip sau khi đã gõ) | `screens/DiscardConfirm.dc.html` |
| 27b | Ảnh QR gửi app ngân hàng (PNG 540 × 540, chỉ có mã) | `screens/QrHandoff.dc.html` |
| 28 | Menu "Thêm giao dịch" (nút +) | `screens/AddMenu.dc.html` |
| 29 | Chụp bill – trạng thái | `screens/BillStates.dc.html` |

Updated for #437:

- `Main.dc.html` (01): a row of three buttons "Nhập tay", "Voice", "Chụp bill" sits between the > 20% alert and "Top danh mục", always visible. Equal width, 44 px high, radius 12, white with `border`, 16 px icon and 13 px semibold label, gap 8; the row fits one line at 320 dp.
- `History`, `Groups`, `Profile` (07, 09, 15): the floating "+" button, same as Tổng quan. It opens the menu 28.
- `AddTxn.dc.html` (04): the header "✕ Thêm giao dịch" sits below the status bar (top safe-area inset added to the 64 px header). With a group as target the three chips Nhập tay / Voice / Chụp bill are active (only when creating, not editing). Switching chip after typing asks first (04c).
- `BillScan.dc.html` (06): the "Ghi vào: <nhóm>" line, as on Voice. Voice and bill results open the form prefilled (amount, note, category, payer when it matches a member); the split stays editable.
- 04b: the category is preselected from keywords in the note ("đi grab hết" → "Di chuyển"); with no match the row shows "Chọn danh mục ›".
- `OnbPermissions.dc.html` (22): "Tiếp tục" on "Thông báo ngân hàng" opens 25 and comes back to step 3, not step 1.

Chụp bill states (Tổng quan row and menu 28, board 29). It is never a dead grey button: while the AI is not confirmed available the label is dimmed (`#A5ABB5`), a 12 px `textMuted` line under the row says why, and a tap re-checks the server.

- Normal: no line.
- Checking: "Đang kiểm tra máy chủ…".
- AI off: "Tính năng AI đang tắt trên máy chủ.".
- Failed: the Vietnamese error text, the code in parentheses, then "Chạm để thử lại.".
- Voice stays available without the AI (rules only) with the line "Chỉ dùng quy tắc offline".

Temporary QR image rules:

- Only non-autofill apps need an image. Android: banks known to accept a direct share get a cache file, never the gallery; otherwise the image goes to the "MoneyMates" album and is deleted silently when the user returns to the app. iOS: deleted on return with one system prompt for all pending images; the user may choose "Không lưu ảnh" (copy account, amount and message to paste instead).
- Deleted earlier when a bank notification matches (Android, opt-in), or a shared receipt matches. "Mở lại <bank>" regenerates the image. Leftovers are swept after 24 hours.
- The image handed to a bank app (27b) is only the QR code: black on white, 4-module white quiet zone, about 540 px (12 px per module), no tag 59, no name, bank, amount, note, footer or logo.
- The text version (27) is only for the group QR popup (13): QR ≥ 70% of the width, 4-module quiet zone, then account name, bank and account number, amount and message below it. No logo and no "Ảnh tạm" footer. The QR in the boards is an illustration, not a real payload.

## Logo

- `logo/logo-a-hai-dong-xu.dc.html`: the chosen logo board (icon, wordmark, small sizes).
- `logo/icon.svg`: the app icon alone (1024 × 1024). The `$` uses Inter 800. Convert the text to a path before generating store icons.
- Wordmark: "Money" in `#111827` + "Mates" in `#0E7C66`, Inter 800, letter-spacing −1px.

## Design tokens (measured from the mockup)

Put these in `apps/mobile/src/theme.ts`. Don't introduce other colours without a design change.

### Colour

| Token | Hex | Use |
| --- | --- | --- |
| `primary` | `#0E7C66` | Brand, primary buttons, active tab, income amounts, links |
| `primaryDark` | `#0A5E4D` | Pressed/hover, text on `primarySoft` |
| `primarySoft` | `#E7F4F0` | Selected chips, icon tiles |
| `primarySoft2` | `#D3EEE6` | Badges ("Tự điền"), focus ring |
| `accent` | `#3DD6B0` | Scanner frame, logo coin, highlights on dark |
| `background` | `#F6F7F9` | Screen background |
| `surface` | `#FFFFFF` | Cards, sheets, tab bar |
| `scannerBg` | `#1B1F24` | Camera screens (QR scan, bill) |
| `text` | `#111827` | Primary text |
| `textMuted` | `#5B6472` | Secondary text, inactive tabs |
| `border` | `#E6E8EC` | Card and input borders |
| `divider` | `#EEF0F3` | Row separators |
| `segmentBg` | `#E9ECF0` | Segmented control track (Chi/Thu) |
| `neutral` | `#A5ABB5` | "Khác" category, placeholders |
| `expense` | `#B42318` | Negative amounts, "Chi" |
| `warningBg` / `warningBorder` / `warningText` | `#FEF3E2` / `#F5D9A8` / `#7A4300` | > 20% spending alert banner |

Category chart colours, in order: `#0E7C66`, `#3B82C4`, `#E08A2E`, `#8B6BC8`, then `#A5ABB5` for the rest. Bank and wallet tiles use a light tint with dark text, e.g. TPBank `#F3E8FF`/`#6B2FB3`, Techcombank `#FDE8E8`/`#A3161A`, MB Bank, VietinBank, ACB `#E0ECFF`/`#1D4E9E`, BIDV `#E0F2F1`/`#0F5E57`, OCB `#FFF1E0`/`#8A4B08`, Vietcombank `#E3F4E8`/`#1E6B37`, ZaloPay `#E0F2FE`/`#075985`, VNPay `#FDE8E8`/`#A3161A`, MoMo `#FCE7F3`/`#9D174D`.

### Typography

Inter (400, 500, 600, 700; 800 for the logo). Sizes in px: 11 (tab labels), 12 (captions), 13 (secondary), 14 (body), 15 (row titles, section headers), 16–17 (screen titles, buttons), 22 (page heading), 28–32 (amount hero).

### Shape and layout

- Screen 390 × 844, horizontal padding 20.
- Radius: 10–12 (small tiles, inputs), 14 (buttons, list cards), 16 (cards), 18 (chips, pill height 36), 20 (hero card), 24 (bottom sheet top corners).
- The "+" button is on all four tabs (Tổng quan, Lịch sử, Nhóm, Hồ sơ): 52 px white circle with `border` and shadow, `right: 20px; bottom: 104px`, opening the menu "Thêm giao dịch". Never on pushed or modal screens (add/edit transaction, scan, voice, bill, settings…); hidden while the keyboard is open. Lists keep 96 px clear at the bottom so the last row scrolls above it. The QR tab button has no long-press menu.
- Touch targets ≥ 44 px. The primary button is 52–54 px tall and fills the width in a bottom bar (white, top border `border`).
- Bottom tab bar: 84 px high. 4 tabs (Tổng quan · Lịch sử · Nhóm · Hồ sơ) plus a 60 px raised round QR button in the centre (`primary`, shadow `0 6px 16px rgba(14,124,102,0.35)`).
- Icons: 24 px stroke icons, stroke width 1.8, rounded caps and joins. No emoji.
- Amounts are formatted `vi-VN` with `đ`: `−55.000đ` (expense, `expense` colour) and `+25.000.000đ` (income, `primary`). Compact chart labels look like `3,2tr`.
