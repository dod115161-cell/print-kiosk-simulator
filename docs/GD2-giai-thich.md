# GĐ2: Giải thích logic từng bước

GĐ2 thêm 4 file: `src/sim/worker.js`, `src/ui/dashboard.js`, `src/ui/agentDiary.js` và `src/main.js`. Ngoài ra có `index.html`, `src/style.css` và `vite.config.js`. Engine GĐ1 gần như giữ nguyên, chỉ thêm 2 thứ: trả về hồ sơ của agent được ghi nhật ký (`diaryAgent`) và thêm field `month` vào dữ liệu từng ngày (để tô vùng mùa vụ).

---

## 1. Vì sao cần Web Worker?

JavaScript trong trình duyệt chạy trên **một luồng chính** (main thread). Luồng này vừa vẽ giao diện vừa xử lý click và kéo thanh trượt. Nếu chạy Monte Carlo 100 lần (khoảng 5 giây) ngay trên luồng chính, trang sẽ "đơ" 5 giây: không kéo được thanh trượt, không bấm được nút.

**Web Worker** là một luồng chạy song song. Luồng chính và worker không dùng chung biến, mà chỉ gửi tin nhắn (`postMessage`) cho nhau. Dữ liệu được *sao chép* khi gửi, nên không có chuyện hai bên cùng sửa một biến.

## 2. `src/sim/worker.js`: giao thức tin nhắn

```
Luồng chính  --{type:'run', id, config, mode, runs, seed}-->  Worker
Worker       --{type:'single', id, result}-->                 (1 lần chạy chi tiết, vẽ ngay)
Worker       --{type:'progress', id, p}-->                    (0..1, cập nhật thanh tiến trình)
Worker       --{type:'mc', id, mc, feasibility, ms}-->        (kết quả Monte Carlo + thẻ khả thi)
```

Từng bước trong `handleRun`:
1. Chạy **1 lần mô phỏng chi tiết** (có dữ liệu từng ngày) rồi gửi ngay. Nhờ vậy biểu đồ "Trang in mỗi ngày" và bảng khách hàng hiện ra sau khoảng 0,1 giây, không phải chờ Monte Carlo.
2. Chạy Monte Carlo. Cứ mỗi 20 lần chạy, worker gửi `progress` một lần.
3. Tính thẻ khả thi bằng `computeFeasibility` (file GĐ1) rồi gửi `mc`.

`handleDiary`: chọn ngẫu nhiên 1 agent và 1 tháng, chạy lại mô phỏng với **cùng seed**, ghi nhật ký agent đó. Nếu agent không dùng kiosk lần nào trong tháng thì thử agent khác (tối đa 40 lần), để nhật ký có nội dung đáng xem.
- `Date.now()` chỉ dùng để chọn *agent nào được xem*. Bản thân mô phỏng vẫn dùng seed nên vẫn tái lập được.

## 3. `src/ui/dashboard.js`: thanh trượt không đơ (tiêu chí #5)

Có 3 kỹ thuật cùng phối hợp:
1. **Hiện giá trị ngay**: sự kiện `input` của thanh trượt chỉ cập nhật con số bên cạnh, việc này rất nhẹ.
2. **Debounce 300ms**: mỗi lần kéo, hẹn giờ chạy sau 300ms. Nếu bạn còn đang kéo thì huỷ hẹn cũ và hẹn lại. Kết quả là chỉ khi tay dừng lại mới chạy mô phỏng một lần.
3. **Huỷ việc cũ**: nếu worker đang bận với yêu cầu cũ thì `worker.terminate()` rồi tạo worker mới, vì kết quả cũ đã vô dụng. Mỗi yêu cầu có `id` tăng dần, và tin nhắn nào có `id` cũ sẽ bị bỏ qua (`if (m.id !== reqId) return`).

Kiểm tra bằng trình duyệt headless: kéo giá từ 1.100 lên 2.500 (15 bước) trong khi đang chạy, đo "long task" trên luồng chính (task > 50ms). Kết quả **0 long task**.

**Công tắc chế độ tính**: ở chế độ Agent, thanh trượt `adoptionRate` bị làm mờ, vì tỷ lệ dùng do utility tự sinh ra. Ở chế độ Đơn giản thì ngược lại: `rivalPrice` và `numAgents` bị làm mờ.

**Nhãn GIẢ ĐỊNH**: thanh trượt nào có key nằm trong `ASSUMED_KEYS` (config.js) thì tự gắn nhãn. Không có nhãn nào được gõ tay.

## 4. Bốn biểu đồ (Chart.js)

| Biểu đồ | Dữ liệu | Ghi chú |
|---|---|---|
| Trang in mỗi ngày | 1 lần chạy chi tiết | plugin `seasonShading` tô nền Mùa thi / Tết / Nghỉ hè, có chú thích chữ (không chỉ dựa vào màu) |
| Lãi tích luỹ | `cumulativeBand` P10/P50/P90 theo tháng | dải P10–P90 là vùng tô giữa 2 đường (`fill: '-1'`); đường nét đứt là capex |
| Phân bố tháng hoàn vốn | histogram 6 nhóm | trục y là % số lần chạy |
| Hài lòng theo tháng | `satisfactionBand` | đường nét đứt là `minSatisfaction`; chế độ Đơn giản hiện thông báo thay biểu đồ |

Mọi biểu đồ có tooltip khi rê chuột. Mỗi biểu đồ chỉ có 1 trục y, không gộp 2 đơn vị khác nhau vào cùng một biểu đồ.

**Đọc dải P10–P90**: 80% số lần chạy nằm trong dải này. Dải hẹp nghĩa là kết quả ít phụ thuộc may rủi. Lưu ý dải hẹp **không** có nghĩa là giả định đúng: Monte Carlo chỉ đo độ ngẫu nhiên khi giả định đã cố định.

## 5. `src/ui/agentDiary.js`: nhật ký 1 agent

Bảng gồm các cột: thời điểm, số trang cần in, lựa chọn (Kiosk / Tiệm photo / Không in), **vì sao** (lấy từ hàm `explain()` ở GĐ1), kết quả (in xong, kẹt giấy và hoàn tiền...), điểm hài lòng. Phía trên là hồ sơ agent: ngành, chỗ ở, giá tối đa chấp nhận, độ kiên nhẫn...

Nhật ký chạy bằng một worker riêng, nên bấm "Xem 1 agent" không làm gián đoạn Monte Carlo đang chạy.

## 6. Hai điều thấy được khi bấm thử

- **Chế độ Đơn giản không nhạy với giá**: kéo giá lên 2.500 đ thì số trang vẫn giữ nguyên, lãi tăng vọt. Đó là đúng theo công thức 8.1 (adoption cố định). Vì vậy chế độ Đơn giản chỉ dùng để *kiểm tra phép tính*, không dùng để kết luận về giá.
- **Chế độ Agent ở giá 2.500 đ**: trang/ngày giảm 800 → 49, thẻ chuyển ĐỎ, xác suất lỗ 100%. Hài lòng chỉ giảm 7,4 → 6,4, vì những người còn dùng là những người có `maxPricePerPage` cao (hiệu ứng chọn lọc). Hài lòng trung bình không kể đến những người đã bỏ đi.
