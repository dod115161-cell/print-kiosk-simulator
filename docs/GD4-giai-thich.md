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

---

# GĐ4 v2: áo HCMUS / UEH và cảnh nét hơn

## 6. `src/scene/student.js`: sinh viên mặc áo trường

File mới, dùng chung cho Chế độ A và đám đông Chế độ B ở GĐ5. `buildStudent({ uniform: 'HCMUS' | 'UEH' })` trả về nhân vật cùng các khớp (`armL`, `armR`, `legL`, `legR`, `head`) để tạo dáng.

Mẫu áo lấy theo 2 ảnh bạn gửi (bảng `UNIFORMS`):

| | HCMUS | UEH |
|---|---|---|
| Thân áo | xanh navy, **dải trắng** ở ngực/vai | xanh ngọc (teal) |
| Cổ áo | navy, 2 sọc trắng | navy |
| Tay áo | navy | tay trái **cam**, tay phải teal viền cam |
| Ngực trái | huy hiệu tròn + "TRƯỜNG ĐẠI HỌC / KHOA HỌC TỰ NHIÊN / ĐHQG-HCM" | "UEH" trắng + "UNIVERSITY" cam |
| Lưng | chữ HCMUS lớn | chữ UEH lớn |

Chữ trên áo được **vẽ bằng canvas** (chữ đơn giản), không dùng ảnh hay logo tải từ ngoài.

**Mẹo dán hình lên thân hình trụ:** texture quấn quanh cylinder theo trục u (0 → 1 = một vòng). Thân áo được tạo với `thetaStart = π`, nên:
- `u = 0.5` nằm ở **chính giữa ngực** (hướng +z);
- đường nối texture (u = 0 / 1) nằm ở **sau lưng**, không ai thấy;
- ngực trái của người mặc = phía +x = u lớn hơn 0.5 một chút.

Mặt trước chỉ chiếm khoảng u 0.375–0.625, nên chữ ngực phải nằm trong khoảng u 0.52–0.62. Nếu đặt to hơn, chữ sẽ "trôi" sang hông như bản thử đầu tiên.

Nhân vật mới có thêm cổ, mặt (mắt, miệng), tóc, tay áo ngắn có viền, cẳng tay, bàn tay, giày, balo có quai đeo. Tất cả vẫn chỉ dùng Box, Sphere, Cylinder.

**Nút "Áo HCMUS / Áo UEH"** trên Chế độ A đổi áo nhân vật chính. Người bạn đứng dưới đèn đường luôn mặc áo trường còn lại, để cảnh có cả hai trường.

Ở bước IDLE, nhân vật quay về phía người xem khoảng 1,6 giây rồi mới quay lại máy, để giám khảo thấy rõ áo trường.

## 7. Vì sao bản v2 nét hơn

| Thay đổi | Tác dụng |
|---|---|
| `setPixelRatio(max(1.5, dpr))` | vẽ ở độ phân giải ≥ 1,5 lần (supersampling), cạnh và chữ bớt răng cưa trên màn hình thường |
| Texture áo 2048×1024, màn hình máy 512×256, nhãn chữ x2 | chữ trên áo, máy, biển hiệu sắc nét khi zoom |
| `anisotropy` tối đa | texture không bị nhoè khi nhìn nghiêng |
| QR dùng `NearestFilter` | ô vuông QR sắc cạnh |
| **Đổ bóng** (`PCFSoftShadowMap`): đèn đường là `SpotLight` chiếu xuống, trăng là `DirectionalLight` | nhân vật và máy có bóng trên mặt đất, nhìn ra khối 3D rõ ràng |
| `ACESFilmicToneMapping` + đèn phụ (fill light) từ phía người xem | vẫn là cảnh đêm nhưng mặt, áo, máy đều đọc được |
| Cylinder 24–32 cạnh, thân áo dẹt (`scale.z = 0.78`) | bớt "ống tròn", giống người hơn |
| Dời cổng trường ra sau | không còn che khung hình |
