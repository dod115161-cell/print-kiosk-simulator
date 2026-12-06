# GĐ4: Giải thích logic từng bước

GĐ4 thêm `src/scene/scene.js` (cảnh 3D Three.js) và sửa `src/ui/modeA.js` để gắn cảnh 3D vào khung bên trái. Nếu trình duyệt không có WebGL, trang tự dùng lại bản 2D của GĐ3.

---

## 1. Nguyên tắc: cảnh 3D chỉ "vẽ lại" state machine

Cảnh 3D **không có logic riêng**. Mỗi khung hình (khoảng 60 lần/giây), vòng lặp trong `modeA.js` làm 2 việc theo đúng thứ tự:

```js
flow.tick(dt);        // 1) state machine cho thời gian trôi
scene3d.update(dt);   // 2) cảnh 3D đọc flow.state / flow.ctx rồi vẽ
```

Trong `update`, cảnh tính mọi thứ từ dữ liệu của state machine:
- **vị trí và tư thế nhân vật** = hàm của (`state`, `ctx.timeInState`);
- **tờ giấy đang chạy ra** = hàm của `ctx.pageTimer / demoMsPerPage` (0 → 1);
- **số tờ trong khay** = `ctx.printed`;
- **màu đèn** = `STATES[state].machine.light`;
- **chữ trên màn hình máy** = `state` + `ctx`.

Vì vậy cảnh 3D, điện thoại và caption **không thể lệch nhau**: cả ba cùng đọc một nguồn.

## 2. Tạm dừng dừng đúng bước (tiêu chí #6)

- `ctx.timeInState` và `ctx.pageTimer` chỉ tăng trong `flow.tick`, mà `tick` không làm gì khi `ctx.paused`. Do đó nhân vật và tờ giấy đứng yên.
- Cảnh có thêm `sceneTime` cho đèn nhấp nháy và bước chân. Biến này cũng chỉ tăng khi `!ctx.paused`.
- Camera chỉ di chuyển khi không tạm dừng.

Kiểm tra bằng trình duyệt: tạm dừng lúc đang in, chụp màn hình, chờ 2 giây rồi chụp lại. Hai ảnh **giống hệt nhau từng byte** (`cmp` báo trùng khớp).

## 3. Dựng hình chỉ bằng Box, Sphere, Cylinder

| Vật | Hình khối |
|---|---|
| **Trạm in** | thân `Box`, sọc xanh `Box`, mặt kính photo `Box` trong suốt, màn hình `Box` dán chữ (CanvasTexture), mã QR `Box` dán hoa văn giả, đèn trạng thái `Sphere` + `PointLight` cùng màu, khe ra giấy và khay `Box`, giấy là `Box` mỏng 6mm |
| **Nhân vật** | thân `Cylinder`, đầu và tóc `Sphere`, balo `Box`; tay, chân là `Cylinder` gắn vào **khớp** (Group đặt ở vai/hông) để xoay như khớp thật; điện thoại `Box` gắn tay phải, xấp giấy `Box` gắn tay trái |
| **Bối cảnh** | KTX (`Box` + cửa sổ sáng/tối ngẫu nhiên có seed), đồng hồ 23:00, tiệm photo cửa cuốn kéo xuống, cổng, đèn đường, sao |

Bảng tên (KÝ TÚC XÁ, TIỆM PHOTO · ĐÃ ĐÓNG CỬA, PRINT KIOSK 24/7) là `Sprite` chữ, không phải model. Không có model 3D tải từ ngoài, không dùng CapsuleGeometry.

**Khớp tay/chân:** cylinder được dời xuống `-len/2` bên trong một Group đặt ở vai. Khi xoay Group, cylinder quay quanh **vai** chứ không quay quanh giữa cánh tay.

## 4. Kịch bản từng trạng thái

| Trạng thái | Nhân vật | Máy | Camera |
|---|---|---|---|
| INTRO (0–1,3s) | giơ tay xem đồng hồ, cúi đầu | đèn xanh | toàn cảnh KTX, tiệm, trạm |
| INTRO (1,3–2,2s) | quay đầu nhìn tiệm photo đã đóng | | |
| INTRO (2,2–4,5s) | đi bộ tới trạm (chân vung bằng `sin`) | | |
| SCAN_QR | giơ điện thoại về phía mã QR | màn hình "Đã kết nối" | lại gần |
| UPLOAD … PAY | cầm điện thoại trước ngực, cúi nhìn (Photo: tay trái đặt giấy lên kính) | màn hình theo bước | trung cảnh |
| PRINTING | quay về phía khay | đèn **vàng nhấp nháy**, từng tờ trượt ra khay | **zoom gần khay** |
| DONE | cầm xấp giấy, đi về KTX | đèn xanh, "File đã được xoá" | lùi ra xa |
| JAMMED / REFUNDING | giơ tay, nhìn đèn | đèn **đỏ**, tờ giấy kẹt nghiêng ở khe | gần |
| DONE_REFUNDED | cầm các trang đã in | "Đã hoàn tiền" | gần |

Chuyển động mượt dùng `smooth(x) = x²(3 − 2x)` (ease in-out). Camera tiến dần về vị trí mới theo `lerp` với hệ số `1 − e^(−2,2·dt)`, nên không phụ thuộc máy nhanh hay chậm.

## 5. Hiệu năng và dự phòng

- Cảnh chỉ được vẽ khi tab Chế độ A đang hiện (`root.offsetParent !== null`).
- `ResizeObserver` cập nhật kích thước canvas khi cửa sổ đổi cỡ hoặc khi xoay điện thoại.
- Chữ trên màn hình máy chỉ vẽ lại khi nội dung đổi, không vẽ mỗi khung hình.
- Không có WebGL thì `createKioskScene` báo lỗi, `modeA.js` bắt lỗi đó và giữ bản 2D.
