# MoneyMates – design references (v1.1)

These files are exported from the approved claude.ai design canvas, so agents can use the real markup and CSS:

- UI for v1.1 (group expenses only, Mate, new colours): <https://claude.ai/artifact/XwPwn3kk2jcSJ6js2SB8v4>, approved on 23/12/2026.
- Logo: the same "Hai đồng xu" shape in the new gradient, `logo/icon.svg` and `screens/Logo.dc.html`.

The design source of truth stays on the canvas. Re-export when it changes. The v1 mockup is superseded; where an old rule and this file disagree, this file wins.

## How to read the screen files

Each `screens/<Name>.dc.html` is one phone screen (390 × 844 px), written as plain HTML with **inline CSS** inside `<x-dc>…</x-dc>`. Ignore the `support.js` line and any `<script type="text/x-dc">` block: they are canvas plumbing. Links between files (`href="Stats.dc.html"`) show the navigation. `screens/canvas.json` holds the screen titles, the layout and the designer's notes.

Agents implement these screens in React Native (`apps/mobile`) and translate the inline CSS to `StyleSheet` / theme tokens. They are visual references, not code to copy. Text in the mockup is sample data. Real data comes from the app. UI strings are Vietnamese, as shown.

Boards that draw a sheet or popup show the page behind it dimmed. The dimmed page is not part of the sheet.

## Screens

### Shell, brand and motion

| Screen | File |
| --- | --- |
| Logo, Mate robot and palette | `screens/Logo.dc.html` |
| Splash: the two coins meet | `screens/Splash.dc.html` |
| "+" opened into an arc | `screens/PlusMenu.dc.html` |
| Mate adding an expense (motion) | `screens/ChatMotion.dc.html` |

### Main pages

| Screen | File |
| --- | --- |
| Home (calendar) | `screens/Main.dc.html` |
| Home, fresh install | `screens/HomeEmpty.dc.html` |
| Day sheet; day with no expenses | `screens/DaySheet.dc.html`, `screens/DayEmpty.dc.html` |
| Month and year picker | `screens/MonthPicker.dc.html` |
| Lịch sử (with a swiped row) | `screens/History.dc.html` |
| Nhóm; no group yet | `screens/Groups.dc.html`, `screens/GroupsEmpty.dc.html` |
| Chi tiết nhóm | `screens/GroupDetail.dc.html` |
| Delete confirmation; when somebody has already paid | `screens/DeleteConfirm.dc.html`, `screens/DeletePaid.dc.html` |
| Tạo/sửa nhóm | `screens/GroupEdit.dc.html` |
| Chi tiết khoản chi | `screens/TxnDetail.dc.html` |
| Thống kê | `screens/Stats.dc.html` |
| Hồ sơ | `screens/Profile.dc.html` |
| Cài đặt | `screens/Settings.dc.html` |
| Danh mục | `screens/Categories.dc.html` |
| Tài khoản nhận tiền | `screens/BankAccounts.dc.html` |
| App thanh toán | `screens/PaymentApps.dc.html` |

### Thêm chi tiêu (one shared sheet)

| Screen | File |
| --- | --- |
| Nhập tay; typing the amount | `screens/AddTxn.dc.html`, `screens/AddAmount.dc.html` |
| Đổi cách chia | `screens/SplitSheet.dc.html` |
| Ghi vào nhóm nào? | `screens/TargetPicker.dc.html` |
| Voice: listening; review before sending | `screens/VoiceAdd.dc.html`, `screens/VoiceReview.dc.html` |
| Chụp bill: camera; AI reading; filled form | `screens/BillScan.dc.html`, `screens/BillRead.dc.html`, `screens/BillForm.dc.html` |
| Chia theo món | `screens/BillItems.dc.html` |
| Sửa khoản chi (same form) | `screens/ChatFix.dc.html` |

### Mate

| Screen | File |
| --- | --- |
| Opening | `screens/ChatStart.dc.html` |
| Voice: listening; review before sending | `screens/ChatVoice.dc.html`, `screens/ChatReview.dc.html` |
| Expenses added | `screens/Chat.dc.html` |
| Group detected; unclear or unknown group | `screens/ChatGroup.dc.html`, `screens/ChatGroupAsk.dc.html` |
| Missing amount or payer | `screens/ChatAsk.dc.html` |
| Spending questions | `screens/ChatQuery.dc.html` |
| Refusal | `screens/ChatRefuse.dc.html` |
| No group; offline | `screens/ChatNoGroup.dc.html`, `screens/ChatOffline.dc.html` |

### Settlement, sharing and backup

| Screen | File |
| --- | --- |
| Tổng kết | `screens/GroupSummary.dc.html` |
| Trả một phần | `screens/PartialPay.dc.html` |
| Popup QR | `screens/QrPopup.dc.html` |
| Gửi tổng kết | `screens/ShareSummary.dc.html` |
| Nhìn lại chuyến đi | `screens/Recap.dc.html` |
| Sao lưu và khôi phục; confirm restore | `screens/Backup.dc.html`, `screens/RestoreConfirm.dc.html` |

### Currency and exchange rate by group

| Screen | File |
| --- | --- |
| Tạo nhóm: currency and optional rate | `screens/FxGroupEdit.dc.html` |
| Sửa nhóm: currency locked, rate added later | `screens/FxGroupEditLocked.dc.html` |
| Chọn tiền tệ; add, edit and delete your own currency | `screens/FxCurrencyPicker.dc.html`, `screens/FxCurrencyAdd.dc.html`, `screens/FxCurrencyEdit.dc.html`, `screens/FxCurrencyEditLocked.dc.html`, `screens/FxCurrencyDelete.dc.html` |
| Đổi cách chia, both currencies | `screens/FxSplitSheet.dc.html` |
| Chi tiết khoản chi, both currencies | `screens/FxTxnDetail.dc.html` |
| Nhóm: amount not converted yet | `screens/FxGroups.dc.html` |
| Tổng kết without a rate; with a rate; dark | `screens/FxSummaryNoRate.dc.html`, `screens/FxSummary.dc.html`, `screens/DarkFxSummary.dc.html` |
| Gửi tổng kết, both currencies | `screens/FxShareSummary.dc.html` |

The rate is written once, in the total area of a screen, never per member. Without a rate only the original currency is shown. Home, Lịch sử and Thống kê reuse the "Chưa quy đổi" row of `FxGroups`. Popup QR and Trả một phần use VND, with the original amount as the small line. Xác nhận thanh toán into a foreign group without a rate asks with the same "1 USD = … đ" field as the group form.

### QR payment and receipts

| Screen | File |
| --- | --- |
| Quét QR | `screens/Scan.dc.html` |
| Xác nhận thanh toán; no group chosen | `screens/PayConfirm.dc.html`, `screens/PayConfirmNoGroup.dc.html` |
| Chọn app thanh toán | `screens/PayAppPicker.dc.html` |
| Nhận biên lai, no match | `screens/ReceiptSheet.dc.html` |
| After the hand-off (banner) | `screens/HandoffReturn.dc.html` * |
| Receipt matched (toast) | `screens/ReceiptMatched.dc.html` * |
| QR image with text, for the group QR popup | `screens/QrImage.dc.html` * |
| QR image for bank apps (code only) | `screens/QrHandoff.dc.html` * |

\* Not redrawn for v1.1. Keep the layout and behaviour, use the v1.1 colours. The QR code itself stays black on white.

### Onboarding

`screens/OnbProfile.dc.html`, `screens/OnbApps.dc.html`, `screens/OnbPermissions.dc.html`, `screens/OnbReceiveAccount.dc.html` (steps 1–4). No tab bar and no Mate button.

### Dark theme

`screens/DarkMain`, `DarkHistory`, `DarkGroups`, `DarkGroupDetail`, `DarkAddTxn`, `DarkChat`, `DarkChatQuery`, `DarkGroupSummary`, `DarkProfile`, `DarkSettings` (`.dc.html`). Every other screen follows the same token mapping.

## Rules the boards cannot show

- **Tab bar:** Home · Lịch sử · + · Nhóm · Hồ sơ, on every page, 84 px high. Sheets, the "Thêm chi tiêu" sheet and Mate cover it. The keyboard covers it.
- **"+":** 60 px raised round button with the gradient. It turns into × (rotate 135°), the page dims, and four 60 px buttons spring out one after another, 70 ms apart, about 0.5 s in total. Tap × or outside to close. Taps work before the animation ends. The board loops only for the demo.
- **Mate button:** 60 px white circle with the robot, right 20 px, above the tab bar (above the footer when a page has one). Not on camera screens, not in onboarding, hidden while the keyboard is open. Lists keep enough space at the bottom that it never covers a row's action.
- **Group card** (in the "Thêm chi tiêu" sheet, Sửa khoản chi and Mate): white card, at least 60 px high, 17 px bold group name, "Đổi nhóm" button. The whole card is one tap target.
- **Every delete asks first** with a popup: expense, group, member, category, bank account.
- **Voice** never saves anything before "Gửi" is tapped.
- **Chụp bill when the AI is unavailable:** never a dead grey button. While checking: "Đang kiểm tra máy chủ…". AI off: "Tính năng AI đang tắt trên máy chủ.". Failed: the Vietnamese error text, the code in parentheses, then "Chạm để thử lại.". Voice stays available with on-device rules.

### Motion

- Every pressable shows a pressed state (scale 0.97 or opacity, 100–150 ms).
- Sheets and popups slide up with a backdrop fade (≤ 250 ms). Toasts and banners slide and fade. Stack screens use the native slide.
- Cards appear one after another. The month total counts up in 0.7 s. Mate blinks and bobs slightly, voice bars follow the volume, three dots while Mate is working.
- Scan and bill screens: a sweep line in the frame, a short flash on QR detection.
- Haptics: light impact on save, pay and hand-off; selection on pickers; error on validation.
- Animations never block input. "Reduce motion" makes every change instant but keeps haptics.

### Temporary QR image

- Only non-autofill apps need an image. Android: banks known to accept a direct share get a cache file, never the gallery; otherwise the image goes to the "MoneyMates" album and is deleted silently when the user returns. iOS: deleted on return with one system prompt for all pending images; the user may choose "Không lưu ảnh".
- Deleted earlier when a shared receipt matches. "Mở lại <bank>" regenerates the image. Leftovers are swept after 24 hours.
- The image handed to a bank app is only the QR code: black on white, 4-module white quiet zone, about 540 px (12 px per module), no tag 59, no text and no logo.
- The text version is only for the group QR popup: QR ≥ 70% of the width, 4-module quiet zone, then account name, bank and account number, amount and message below it.

## Logo

- `logo/icon.svg`: the app icon alone (1024 × 1024). The `$` uses Inter 800. Convert the text to a path before generating store icons.
- `logo/logo-a-hai-dong-xu.dc.html` is the v1 board: same shape, old colours. Use it only for the shape.
- Wordmark: "Money" in `text` + "Mates" in `primary`, Inter 800, letter-spacing −1 px.

## Design tokens

Put these in `apps/mobile/src/theme.ts` as a light and a dark set. Components read the active set and never hard-code a hex value. Don't introduce other colours without a design change.

### Brand

| Token | Value | Use |
| --- | --- | --- |
| `gradient` | 135°, `#00836B` → `#3E63E6` | Logo, primary buttons, "+", sheet headers, Home calendar header, user's chat bubbles. The same in both themes, with white text |
| `mateGradient` | `#00A284` → `#3E63E6` | Mate robot |
| `mateFace` / `mint` / `antenna` | `#10264F` / `#8CF0D2` / `#FFC27A` | Robot face, eyes and coin, antenna |

### Light and dark

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `background` | `#F6FAFD` | `#0F1726` | Screen background |
| `surface` | `#FFFFFF` | `#1A2436` | Cards, sheets, tab bar |
| `text` | `#111827` | `#F1F5FB` | Primary text |
| `textMuted` | `#5B6472` | `#A9B5C7` | Secondary text, inactive tabs |
| `primary` | `#08705F` | `#6FE0C2` | Links, outlines, selected text, active tab |
| `primarySoft` | `#DDF6EC` | `#143A35` | Selected chips, positive notes |
| `primarySoft2` | `#C2EEDD` | `#1B4A42` | Badges, focus ring |
| `border` | `#E1E9F1` | `#2C3A51` | Card and input borders |
| `divider` | `#ECF1F6` | `#263349` | Row separators |
| `segmentBg` | `#E9ECF0` | `#0F1726` | Segmented control track, keypad |
| `neutral` | `#A5ABB5` | `#8592A6` | "Khác", placeholders |
| `danger` | `#B3261E` | `#FFA29A` | Delete, money owed. A filled delete button is `#B3261E` with white text in both themes |
| `warningBg` / `warningText` | `#FFF1C2` / `#6B3D00` | `#40371A` / `#FFDF9A` | > 20% alert, warnings, "Kiểm tra lại" |

### Pastel pairs (tiles, cards)

| Name | Light bg / fg | Dark bg / fg |
| --- | --- | --- |
| green | `#DDF6EC` / `#08705F` | `#143A35` / `#6FE0C2` |
| blue | `#DDEBFF` / `#0B4F8A` | `#1B3156` / `#A9D2FF` |
| violet | `#E8E4FF` / `#5B3BB5` | `#2B2A55` / `#CDBBFF` |
| orange | `#FFE8D6` / `#8A3F00` | `#45301F` / `#FFC79A` |
| yellow | `#FFF1C2` / `#6B3D00` | `#40371A` / `#FFDF9A` |
| pink | `#FFE1EC` / `#9D174D` | `#442436` / `#FFB0CF` |
| red | `#FFE1DE` / `#A3161A` | `#47292A` / `#FFB3AD` |
| sky | `#DDF3FB` / `#075985` | `#17384A` / `#A5E3FF` |
| sand | `#F6E7D8` / `#6B4423` | `#40331F` / `#F0CFAE` |

Category tiles use these pairs, see `screens/Categories.dc.html`: Ăn uống green, Di chuyển orange, Lưu trú violet, Mua sắm blue. Chart bars: Lưu trú `#7A4FD0`, Ăn uống `#00A284`, Di chuyển `#E98A3C`, then `#1874C7`, and `neutral` for the rest. Member avatars: Tôi uses the gradient, then `#1874C7`, `#C2540A`, `#7A4FD0`, with white letters.

A colour the user picked in v1 (stored on a category) maps to the closest pair, it is not lost.

### Typography

Inter (400, 500, 600, 700; 800 for the logo). Sizes in px: 11 (tab labels, day totals), 12 (captions), 13 (secondary), 14 (body), 15 (row titles), 16–17 (screen titles, buttons, group name), 22 (page heading), 28–44 (amounts).

### Shape and layout

- Screen 390 × 844, horizontal padding 20. Everything still fits at 320 dp wide and with large system text.
- Radius: 10–12 (small tiles, inputs), 14 (buttons, list cards), 16 (cards), 18–22 (chips, pills), 20 (hero card, popups), 28 (sheet top corners).
- Touch targets ≥ 44 px. The primary button is 52–54 px tall.
- Icons: 24 px stroke icons, stroke width 1.8–2, rounded caps and joins. No emoji.
- Amounts are formatted `vi-VN` with `đ`: `2.400.000đ`, no minus sign on an expense. Compact labels look like `120k` and `1,2tr`.
