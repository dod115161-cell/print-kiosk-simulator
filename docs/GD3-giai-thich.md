# GĐ3: Giải thích logic từng bước

GĐ3 thêm `src/flow/stateMachine.js` (bộ não của Chế độ A), `src/ui/phone.js` (khung điện thoại) và `src/ui/modeA.js` (ghép điện thoại, caption, nút bấm và cảnh 2D tạm). Cảnh 2D này sẽ được thay bằng Three.js ở GĐ4. `main.js` có thêm router nhỏ theo `#mode-a` / `#mode-b`. Script `npm run check:flow` dùng để kiểm tra tiêu chí #6.

`modeA.js` là file mình thêm ngoài cấu trúc mục 6, vì cần một nơi ghép các phần của Chế độ A lại với nhau.

---

## 1. State machine là gì, vì sao chỉ có MỘT?

**State machine** (máy trạng thái) = tại mỗi thời điểm hệ thống ở đúng 1 trạng thái (ví dụ `PAY`). Muốn đổi trạng thái thì phải gửi một **event** (`tap`, `timeout`, ...), và chỉ những cặp (trạng thái, event) có trong bảng `TRANSITIONS` mới được phép.

**Single source of truth**: điện thoại, caption và cảnh 3D (GĐ4) đều **không tự quyết** trạng thái. Chúng chỉ:
- **đọc** `flow.state`, `flow.ctx` qua `flow.subscribe(fn)`, mỗi khi có thay đổi thì vẽ lại;
- **gửi** event qua `flow.send(...)`.

Nhờ vậy, điện thoại không bao giờ hiện "Đang in" trong khi cảnh 3D vẫn đang ở bước trả tiền.

## 2. Bảng `STATES`: mỗi trạng thái định nghĩa 4 thứ

| Field | Ý nghĩa |
|---|---|
| `phone` | màn hình điện thoại cần vẽ |
| `character` | nhân vật đang làm gì |
| `machine.light` | đèn máy: `green`, `yellow-blink`, `red` |
| `caption` | câu giải thích ý nghĩa bước đó |

Thêm 2 loại hẹn giờ:
- `auto`: số ms trước khi **nhân vật** tự bấm. Chỉ chạy ở chế độ "Tự chạy".
- `machineMs` / `webhookDelayMs` / `demoMsPerPage`: thời gian **máy** tự làm việc (webhook, in từng tờ, hoàn tiền). Chạy ở **cả hai** chế độ, vì máy không chờ người bấm.

## 3. Bảng `TRANSITIONS` và quy tắc an toàn

```
INTRO → IDLE → SCAN_QR → UPLOAD → CHOOSE_OPTIONS → REVIEW_PRICE → PAY → WAIT_CONFIRM
WAIT_CONFIRM --paymentConfirmed--> PRINTING --timeout--> DONE
PRINTING --jam--> JAMMED → REFUNDING → DONE_REFUNDED
```

**Quy tắc an toàn được giữ ở 3 lớp:**
1. Trong `TRANSITIONS`, `PRINTING` chỉ xuất hiện đúng một lần: từ `WAIT_CONFIRM` qua `paymentConfirmed`.
2. Event `paymentConfirmed` bị từ chối nếu không ở `WAIT_CONFIRM` hoặc khách chưa bấm trả tiền (`ctx.paid`).
3. Hàm `go(to)` kiểm tra lần cuối: vào `PRINTING` mà `paid && paymentConfirmed` chưa đúng thì từ chối và ghi vào `ctx.rejected`.

Phân biệt `paid` và `paymentConfirmed`: khách bấm "Tôi đã chuyển khoản" chỉ đặt `paid = true`, như vậy **chưa đủ** để in. Phải có webhook "giả lập ngân hàng" (sau `webhookDelayMs` = 2 giây) mới đặt `paymentConfirmed = true`. Đây đúng là điều cần thuyết phục giám khảo: máy không tin lời khách, chỉ tin ngân hàng.

## 4. Thời gian: `tick(dt)` thay vì `setTimeout`

State machine **không có `setTimeout` nào**. `modeA.js` có một vòng lặp `requestAnimationFrame` (khoảng 60 lần/giây), mỗi lần gọi `flow.tick(dt)` với `dt` là số ms đã trôi qua.

- **Tạm dừng** = `ctx.paused = true`, khi đó `tick` không làm gì nên mọi bộ đếm giờ đứng yên. CSS thêm class `.paused` để dừng luôn các animation (đèn nhấp nháy, vạch quét QR). GĐ4 cảnh 3D cũng đọc `ctx.paused`, nên sẽ dừng đúng bước.
- `dt` bị kẹp tối đa 100ms: khi bạn chuyển tab rồi quay lại, trình duyệt không "nhảy cóc" qua nhiều bước một lúc.
- Lợi ích lớn: **test được bằng Node** mà không cần chờ thời gian thật, vì script chỉ gọi `tick(50)` nhiều lần.

## 5. Kẹt giấy và hoàn tiền

- Bấm "Mô phỏng kẹt giấy" **trước** khi in: `ctx.jamArmed = true`, và máy sẽ kẹt ở khoảng giữa lệnh in (`jamAtSide = floor(tổng/2) + 1`).
- Bấm **trong lúc** in: kẹt ngay ở trang đang in.
- Khi vào `REFUNDING`: `refundAmount = (totalSides − printed) × unitPrice`. Đây là **đúng tiền các trang chưa in**, các trang đã in vẫn tính tiền và khách được cầm về.
- Khách chọn "Hoàn tiền" hoặc "Mã in bù". Ở chế độ tự chạy, nhân vật chọn hoàn tiền.

**Giá** (`computePrice`): `đơn giá = (màu ? 3000 : 1000) × (A3 ? 2 : 1)` và `tổng = số trang × số bản × đơn giá`. In 2 mặt không đổi giá mỗi mặt, nhưng tiết kiệm giấy. Hệ số A3 = 2 là GIẢ ĐỊNH mới thêm vào config.

## 6. `phone.js`

- Mỗi trạng thái có một hàm vẽ HTML (`screens.upload`, `screens.pay`, ...).
- **Chỉ vẽ lại khi có gì đó thay đổi** (`key`), để form tuỳ chọn không bị xoá khi đang chọn.
- Một trình nghe click duy nhất (event delegation) đọc `data-act` của nút rồi gửi event.
- Mã VietQR là **hoa văn giả** sinh bằng công thức, có ghi rõ "GIẢ LẬP, không quét được". Nút ví điện tử không dùng tên hay logo thương hiệu thật.
- Ở chế độ "Tự chạy", các nút trên điện thoại bị khoá và nút chính nhấp nháy nhẹ, để người xem thấy nhân vật sắp bấm nút nào.

## 7. Kết quả `npm run check:flow`

- Tự chạy đi hết 10 bước tới DONE; file bị xoá; giá 5 trang × 1.000đ = 5.000đ.
- Webhook giả ở bước PAY bị từ chối. Không bấm trả tiền thì đứng yên ở PAY mãi.
- **Fuzz test**: 3000 chuỗi gồm 60 event và tick ngẫu nhiên, trong đó 213 lần vào PRINTING hợp lệ và **0 lần vi phạm**.
- Kẹt giấy tự chạy: in 2/5, hoàn 3 × 1.000đ = 3.000đ. Kẹt giấy khi tự thao tác (2 bản, màu, A3): in 4/10, hoàn 6 × 6.000đ = 36.000đ, dạng mã in bù.
- Tạm dừng 30 giây ở trang 2/5: đứng yên đúng bước, đúng trang. Bấm tiếp tục thì in nốt tới DONE.
