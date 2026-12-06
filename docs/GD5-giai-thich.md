# GĐ5: Giải thích logic từng bước

GĐ5 thêm `src/scene/crowd.js` (cảnh 3D cả KTX) và gắn nó vào Chế độ B (`src/ui/dashboard.js`), ngay trên các biểu đồ. Cảnh này **phát lại** đúng những gì engine đã mô phỏng, không tự bịa thêm người.

---

## 1. Engine ghi lại nhật ký sự kiện

Bước 1. Khi worker chạy lần mô phỏng chính, nó gọi `runSimulation(..., { recordEvents: true })`.

Bước 2. Mỗi lần có một sinh viên đến, engine ghi 1 dòng vào các mảng số (typed array):

| Mảng | Ý nghĩa |
|---|---|
| `t` | thời điểm đến (phút tính từ 01/09/2026) |
| `kind` | 0 in thành công, 1 bỏ về vì hàng dài, 2 kẹt giấy, 3 lỗi mạng, 4 hết giấy/mực, 5 đi tiệm photo |
| `wait` | số phút phải xếp hàng |
| `dur` | số phút máy in |
| `who` | mã agent (để chọn áo HCMUS/UEH và màu tóc ổn định) |
| `down` | các cặp [bắt đầu, kết thúc] khi máy ngừng (kẹt giấy, chờ nạp giấy) |

Bước 3. Một năm có khoảng 45.000 dòng. Worker gửi các mảng này về trang bằng **transferable** (chuyển quyền sở hữu bộ nhớ, không sao chép) nên gần như tức thì.

## 2. Mỗi người là "hàm thuần" của thời gian T

Cảnh không lưu trạng thái từng người. Mỗi khung hình nó chỉ biết đồng hồ mô phỏng `T` (phút). Với mỗi sự kiện i:

1. Đi từ KTX tới máy: từ `t[i] − walk` đến `t[i]`.
2. Xếp hàng: từ `t[i]` đến `t[i] + wait[i]`. Vị trí trong hàng = số người đến trước mà chưa xong.
3. In: thêm `dur[i]` phút đứng trước máy.
4. Đi về KTX.

Vì vị trí chỉ phụ thuộc vào `T`, có thể **tua tới bất kỳ ngày nào** (thanh trượt ngày, nút Mùa thi/Tết/Hè) mà không phải chạy lại từ đầu. Tạm dừng thì `T` đứng yên nên mọi người đứng yên.

Tìm nhanh: các sự kiện đã sắp theo `t`, nên dùng **tìm kiếm nhị phân** để lấy đoạn sự kiện gần `T`. Kiểm tra "máy có đang hỏng lúc T không" cũng dùng nhị phân trên `down`.

## 3. Giãn thời gian để mắt kịp nhìn

Ở tốc độ 30 phút mô phỏng/giây, đi bộ 2,5 phút chỉ kéo dài 0,08 giây thật, nhìn như cảnh trống. Vì vậy:

- thời gian đi bộ hiển thị = `max(2.5, tốc độ × 1.2)` phút mô phỏng (luôn khoảng 1,2 giây thật);
- thời gian đứng in hiển thị = `max(0.5, tốc độ × 0.5)` phút.

Đây **chỉ là hiển thị**, số liệu (lượt in, hàng chờ, doanh thu) vẫn lấy nguyên từ engine. Ghi chú này có trong HUD.

## 4. Vẽ nhiều người bằng InstancedMesh

Mỗi bộ phận (chân, giày, thân dưới, thân trên, cổ áo, đầu, tóc, 2 tay, balo, dấu trạng thái) là **một** `InstancedMesh` chứa tối đa 80 bản sao. Cả đám đông chỉ tốn khoảng 11 lệnh vẽ thay vì 80 × 11. Hình khối vẫn chỉ là Box, Sphere, Cylinder.

Màu áo: theo `who` và `crowdUehShare = 0.4` (GIẢ ĐỊNH), áo HCMUS xanh navy, áo UEH xanh ngọc có tay cam.

Giới hạn 80 người: nếu cùng lúc có nhiều hơn, cảnh vẽ 80 người đầu và HUD ghi "Hiển thị 80/Y người (mẫu tối đa 80)".

## 5. Dấu trạng thái trên đầu

- Không có dấu: đang đi / xếp hàng / in bình thường.
- **Đỏ**: bỏ về vì hàng quá dài, hoặc gặp kẹt giấy / hết giấy.
- **Cam**: lỗi mạng (được hoàn tiền).
- Người chọn tiệm photo đi về phía tiệm, và **bị ẩn khi tiệm đóng cửa** (tiệm mở theo giờ trong config).

## 6. Ngày và đêm, mùa

`applyDaylight(giờ)` đổi màu trời, độ sáng đèn bán cầu, trăng, đèn đường, cửa sổ KTX và sao theo giờ trong ngày. Ban ngày dùng ánh sáng trung tính để màu áo không bị ám xanh.

HUD ghi giờ, ngày, thứ và nhãn mùa: **Mùa thi** (examWeeks, GIẢ ĐỊNH), **Tết**, **Nghỉ hè**, **Học kỳ bình thường**; cùng số lượt in, số trang hôm nay, số người đang xếp hàng, tiệm photo mở/đóng.

## 7. Hiệu năng

- Pixel ratio tối đa 1,5, shadow map 1024.
- Chỉ vẽ khi tab Chế độ B đang mở **và** khung cảnh đang nằm trên màn hình (`IntersectionObserver`), nên đọc biểu đồ không tốn GPU.
- Trong trình duyệt headless (WebGL phần mềm) mỗi khung mất khoảng 100–160 ms; trên máy có GPU thật sẽ mượt hơn nhiều.

## 8. Câu hỏi tự kiểm tra

1. Vì sao tua sang ngày khác không cần chạy lại mô phỏng?
2. Nếu tăng tốc độ lên 240, thời gian đi bộ hiển thị là bao nhiêu phút mô phỏng, và số lượt in trong HUD có đổi không?
3. Dấu đỏ và dấu cam trên đầu khác nhau ở điểm nào về tiền của sinh viên?
