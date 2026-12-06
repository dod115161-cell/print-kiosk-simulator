# Print Kiosk Simulator

Mô phỏng trạm in tự phục vụ 24/7 cho cuộc thi khởi nghiệp sinh viên (HCMUS).
Toàn bộ là GIẢ LẬP: không backend, không thanh toán thật, không gọi API AI nào.
Agent là agent theo LUẬT (rule-based), chạy trong trình duyệt.

> Mô phỏng dựa trên giả định, không phải dự báo thị trường.

## Trạng thái

- [x] GĐ1: config + rng + engine (Đơn giản, Agent) + agents + hài lòng (chạy ở console)
- [x] GĐ2: worker + dashboard + biểu đồ + thẻ khả thi + nhật ký agent
- [x] GĐ3: state machine + điện thoại + caption
- [x] GĐ4: cảnh 3D Chế độ A
- [x] GĐ5: đám đông Chế độ B (phát lại nhật ký sự kiện bằng 3D)
- [x] GĐ6: trang Giới thiệu + tách gói Three.js + deploy (GitHub Pages / Vercel)

## Chạy trên máy của bạn

1. Cài **Node.js bản LTS** (22 trở lên) từ https://nodejs.org. Kiểm tra: `node -v`.
2. Giải nén, mở Terminal (Windows: PowerShell) trong thư mục dự án.
3. Lần đầu: `npm install` (tải Vite và Chart.js vào `node_modules`, mất khoảng 1 phút).
4. Mở web: `npm run dev`, rồi mở địa chỉ Terminal in ra (thường là http://localhost:5173).
5. Kiểm tra số ở console (GĐ1): `npm run check`. Kiểm tra state machine (GĐ3): `npm run check:flow`.

Dừng web: bấm `Ctrl + C` trong Terminal.

Trang mở ra là **Giới thiệu** (`#home`). Chế độ A: `#mode-a`. Chế độ B: `#mode-b`.

## Đưa lên mạng (deploy)

**Cách 1: GitHub Pages (tự động).** Repo đã có `.github/workflows/deploy.yml`.
1. Trên GitHub mở repo → **Settings** → **Pages**.
2. Mục **Source** chọn **GitHub Actions**.
3. Mỗi lần push lên `main`, GitHub tự build và đăng. Xem tiến trình ở tab **Actions**.
4. Địa chỉ web: `https://<tên-tài-khoản>.github.io/print-kiosk-simulator/`.

**Cách 2: Vercel.** Vào https://vercel.com → **Add New → Project** → chọn repo này → để mặc định (Framework: Vite, Build: `npm run build`, Output: `dist`) → **Deploy**.

**Cách 3: 1 file HTML chạy không cần cài gì.** `npm run build:offline` tạo `dist-offline/index.html` (gộp toàn bộ JS, CSS, worker vào 1 file). Bấm đúp file đó là mở được bằng Chrome/Edge, không cần mạng.

**Cách 4: thử bản build trên máy.** `npm run build` rồi `npm run preview` (mở http://localhost:4173).

## Cấu trúc

```
index.html             khung trang (thanh trên, dòng cảnh báo cố định)
vite.config.js         cấu hình Vite (worker dạng ES module, đường dẫn tương đối)
src/main.js            điểm vào + router (#home, #mode-a, #mode-b), tải Chế độ A/B khi cần
src/style.css          giao diện (xanh dương, responsive)
src/config.js          mọi giả định (GIẢ ĐỊNH), một nơi duy nhất
src/sim/rng.js         seeded RNG (mulberry32), normal, lognormal, Poisson
src/sim/agents.js      sinh agent, utility, hài lòng, trí nhớ, truyền miệng
src/sim/engine.js      lịch, hàng đợi FIFO, sự cố, tiền, Monte Carlo
src/sim/feasibility.js thẻ khả thi Xanh/Vàng/Đỏ + 3 câu template
src/sim/worker.js      Web Worker bọc engine
src/ui/landing.js      trang Giới thiệu: vấn đề, 6 bước, trước/sau, mô hình kinh doanh, rủi ro, lộ trình, persona
src/ui/dashboard.js    Chế độ B: thanh trượt, biểu đồ, bảng, thẻ khả thi
src/ui/agentDiary.js   nhật ký 1 agent
src/flow/stateMachine.js  state machine Chế độ A (single source of truth)
src/ui/phone.js        khung điện thoại HTML/CSS
src/ui/modeA.js        ghép Chế độ A: cảnh 3D (hoặc 2D dự phòng), điện thoại, caption, nút
src/scene/scene.js     cảnh 3D Three.js Chế độ A, gồm INTRO 23h
src/scene/student.js   sinh viên low-poly mặc áo HCMUS / UEH (dùng chung cho GĐ5)
src/scene/crowd.js     cảnh 3D đám đông KTX Chế độ B (InstancedMesh, ngày/đêm, mùa)
src/data/personas.json 10 persona MẪU (thay bằng file thật của bạn)
docs/                  giải thích logic từng giai đoạn bằng tiếng Việt
```
