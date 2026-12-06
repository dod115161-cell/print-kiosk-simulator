# Print Kiosk Simulator

Mô phỏng trạm in tự phục vụ 24/7 cho cuộc thi khởi nghiệp sinh viên (HCMUS).
Toàn bộ là GIẢ LẬP: không backend, không thanh toán thật, không gọi API AI nào.
Agent là agent theo LUẬT (rule-based), chạy trong trình duyệt.

> Mô phỏng dựa trên giả định, không phải dự báo thị trường.

## Trạng thái

- [x] GĐ1: config + rng + engine (Đơn giản, Agent) + agents + hài lòng (chạy ở console)
- [ ] GĐ2: worker + dashboard + biểu đồ + thẻ khả thi + nhật ký agent
- [ ] GĐ3: state machine + điện thoại + caption
- [ ] GĐ4: cảnh 3D Chế độ A
- [ ] GĐ5: đám đông Chế độ B
- [ ] GĐ6: landing + deploy

## Chạy thử GĐ1

Cần Node.js 18 trở lên. Chưa cần `npm install` vì GĐ1 không có thư viện ngoài.

```bash
npm run check
```

Script `scripts/stage1-check.mjs` in ra các tiêu chí nghiệm thu số 1, 2, 3, 4, 7,
một lần Monte Carlo chế độ Agent, thẻ khả thi và nhật ký của một agent.

## Cấu trúc (GĐ1)

```
src/config.js          mọi giả định (GIẢ ĐỊNH), một nơi duy nhất
src/sim/rng.js         seeded RNG (mulberry32), normal, lognormal, Poisson
src/sim/agents.js      sinh agent, utility, hài lòng, trí nhớ, truyền miệng
src/sim/engine.js      lịch, hàng đợi FIFO, sự cố, tiền, Monte Carlo
src/sim/feasibility.js thẻ khả thi Xanh/Vàng/Đỏ + 3 câu template
src/data/personas.json 10 persona MẪU (thay bằng file thật của bạn)
docs/GD1-giai-thich.md giải thích logic từng bước bằng tiếng Việt
```
