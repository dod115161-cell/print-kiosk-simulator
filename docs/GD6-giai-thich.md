# GĐ6: Giải thích logic từng bước

GĐ6 thêm trang **Giới thiệu** (`src/ui/landing.js`), làm nó thành trang mặc định, tách Three.js ra gói riêng chỉ tải khi cần, và thêm hướng dẫn đưa web lên mạng.

---

## 1. Router: trang mặc định là Giới thiệu

Bước 1. `src/main.js` có bảng `views` gồm 3 trang: `home`, `mode-a`, `mode-b`.

Bước 2. Khi địa chỉ đổi (`#home`, `#mode-a`, `#mode-b`), hàm `show` ẩn trang cũ, hiện trang mới. Địa chỉ lạ hoặc trống thì về `home`.

Bước 3. Mỗi trang chỉ được dựng **lần đầu tiên** người dùng mở nó. Lần sau chỉ ẩn/hiện nên không mất trạng thái (ví dụ mô phỏng Chế độ B vẫn còn).

## 2. Tải Three.js khi cần (tách gói)

Trước GĐ6, `main.js` import thẳng `modeA.js` và `dashboard.js`, nên trang nào cũng phải tải Three.js (~570 kB).

Bây giờ:

```js
'mode-a': { mount: (el) => import('./ui/modeA.js').then((m) => m.mountModeA(el)) },
```

`import()` có dấu ngoặc là **import động**: Vite tách file đó (và Three.js) thành gói riêng, trình duyệt chỉ tải khi người dùng bấm vào Chế độ A hoặc B. Trang Giới thiệu chỉ khoảng 30 kB JS nên mở rất nhanh trên điện thoại khi giám khảo quét QR.

Three.js không thể nhỏ hơn 500 kB, nên `vite.config.js` đặt `chunkSizeWarningLimit: 650` để bỏ cảnh báo, kèm chú thích lý do.

## 3. Nội dung trang Giới thiệu

| Phần | Lấy số từ đâu |
|---|---|
| Vấn đề (tiệm đóng 21h, xếp hàng, đi xa) | `rivalClosesAtHour`, `rivalWaitMinutes`, `walkMinutes` trong config, có nhãn GIẢ ĐỊNH |
| Giải pháp 6 bước | khớp với 6 nhóm trạng thái của state machine Chế độ A |
| Trước và sau | **chạy 1 lần mô phỏng** (xem mục 4) |
| Địa điểm | danh sách đề xuất, ghi rõ chưa khảo sát |
| Mô hình kinh doanh | bảng đọc thẳng từ `CONFIG`; nhãn GIẢ ĐỊNH hiện nếu khoá nằm trong `ASSUMED_KEYS` |
| Rủi ro và cách giảm | các con số (kẹt giấy, lỗi mạng, nạp giấy, giá) cũng đọc từ config |
| Lộ trình | 4 mốc: khảo sát, thí điểm, thay số GIẢ ĐỊNH bằng số thật, mở rộng |
| Chân dung người dùng | thẻ đọc từ `personas.json` (đang là file **MẪU**) |

Đổi một con số trong `config.js` thì trang Giới thiệu, Chế độ A và Chế độ B cùng đổi theo.

## 4. "Trước và sau" tính thế nào

Bước 1. Sau khi trang hiện ra (đợi 50 ms để không làm chậm lúc mở), chạy `runSimulation` chế độ **Đơn giản**, seed 1, có ghi nhật ký sự kiện. Mất vài mili giây.

Bước 2. Thời gian **trước** (ra tiệm photo) cho 1 sinh viên KTX in 10 trang:
`đi bộ ra tiệm × 2 + chờ ở tiệm + thời gian in = 10×2 + 8 + 0,5 ≈ 29 phút`.

Bước 3. Thời gian **sau** (kiosk ở sảnh):
`đi bộ tới kiosk × 2 + thời gian chờ trung bình (từ mô phỏng) + thời gian in ≈ 5 phút`.

Bước 4. Đếm trong nhật ký các lượt in thành công rơi vào giờ tiệm đóng (21h đến 7h). Với giả định hiện tại khoảng **39%**: những lượt này trước đây không in được.

Lưu ý: chờ trung bình cả năm rất thấp vì phần lớn thời gian không ai xếp hàng; mùa thi sẽ lâu hơn (xem Chế độ B).

## 5. Đưa lên mạng

- **GitHub Pages**: file `.github/workflows/deploy.yml` tự build và đăng mỗi lần push lên `main`. Chỉ cần vào Settings → Pages → Source chọn **GitHub Actions** một lần.
- **Vercel**: nhập repo, để cấu hình mặc định.
- `vite.config.js` có `base: './'` (đường dẫn tương đối) nên chạy được cả ở `https://<tài-khoản>.github.io/print-kiosk-simulator/`.

## 6. Câu hỏi tự kiểm tra

1. Vì sao mở trang Giới thiệu không tải Three.js, còn bấm Chế độ A thì có?
2. Nếu tăng `walkMinutes['KTX'].rival` từ 10 lên 15, thời gian "Trước" đổi thành bao nhiêu?
3. Con số "39% lượt in rơi vào giờ tiệm đóng" phụ thuộc vào giả định nào trong config?
