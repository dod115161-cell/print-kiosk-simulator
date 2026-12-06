# GĐ1: Giải thích logic từng bước

Tài liệu này đi qua từng file của GĐ1 theo thứ tự nên đọc. Mỗi phần có: file làm gì, logic từng bước, và những chỗ là GIẢ ĐỊNH.

---

## 1. `src/config.js`: một nơi duy nhất cho mọi giả định

**Vì sao cần?** Nếu con số nằm rải rác trong nhiều file, khi giám khảo hỏi "giá 1000đ lấy ở đâu?" bạn sẽ không trả lời được. Gom về một chỗ thì:
- mọi số đều có comment `// GIẢ ĐỊNH` ngay bên cạnh;
- `ASSUMED_KEYS` liệt kê các key là giả định, để GĐ2 hiện nhãn "GIẢ ĐỊNH" trên giao diện;
- `makeConfig(overrides)` tạo một **bản sao** config rồi sửa vài giá trị. Thanh trượt và test không bao giờ sửa CONFIG gốc, nên không có chuyện chạy test này làm hỏng test khác.

**Những số mình tự thêm (spec chưa có), đều ghi GIẢ ĐỊNH:**

| Key | Giá trị | Ý nghĩa |
|---|---|---|
| `colorShare` | 0.1 | 10% lượt in màu |
| `pagesPerJobSigma` | 0.6 | độ phân tán số trang/lượt (lognormal) |
| `rivalPriceColor` | 2500 | giá in màu ở tiệm |
| `rivalWaitMinutes` | 8 | thời gian chờ ở tiệm |
| `jamDowntimeHours` | 1 | kẹt giấy thì máy dừng 1 giờ chờ người tới gỡ |
| `examWeeks` | 4 khoảng | lịch thi bạn đã đồng ý |
| `hourlyShape` | 24 số | cao nhất 20h-23h, thấp nhất 2h-6h |
| `walkMinutes` | theo housing | phút đi bộ tới kiosk / tới tiệm |
| `initialAwareness` | 0.4 | 40% SV biết kiosk ngày đầu |
| `dailyAwarenessGrowth` | 0.003 | mỗi ngày 0,3% SV thấy poster/QR |
| `goodExperienceBoost` | 0.1 | trải nghiệm tốt thì tăng 10% "cơ hội" quay lại |
| `utility.*`, `satisfaction.*` | | trọng số công thức (mục 3) |

**Một chỗ mình phải diễn giải:** công tắc `toggles.seasonality = false` tắt **cả** hệ số theo tháng, tuần thi **và** hệ số thứ trong tuần. Lý do: dowFactor trung bình chỉ là (5×1 + 0.8 + 0.6)/7 ≈ 0.914, nên nếu vẫn giữ nó thì tiêu chí #2 sẽ ra khoảng 12.300 trang chứ không phải 13.500. Nghĩa là khi **bật** mùa vụ, nhu cầu trung bình ngày thường thấp hơn công thức gốc khoảng 9%. Đây là điều bạn nên biết khi trình bày.

---

## 2. `src/sim/rng.js`: số ngẫu nhiên có seed

**Vì sao không dùng `Math.random()`?** Vì nó cho kết quả khác nhau mỗi lần chạy, nên không thể kiểm tra "cùng seed thì cùng kết quả" (tiêu chí #3), và không debug được.

**Logic:**
1. `createRng(seed)` dùng thuật toán **mulberry32**: từ một số nguyên 32-bit, mỗi lần gọi `next()` sẽ trộn bit để ra số mới trong [0, 1). Cùng seed thì cùng dãy số.
2. `normal()`: biến đổi **Box-Muller** biến 2 số đều thành 2 số theo phân phối chuẩn N(0,1). Số thứ hai được giữ lại cho lần gọi sau.
3. `lognormalMean(mean, sigma)`: lognormal có đuôi dài bên phải. Phần lớn lượt in ít trang, thỉnh thoảng có lượt in rất nhiều. Nếu đặt `mu = ln(mean) − sigma²/2` thì **trung bình đúng bằng `mean`**. Đây là lý do tiêu chí #2 ra đúng 13.500.
4. `poisson(lambda)`: phương pháp Knuth là nhân dần các số ngẫu nhiên tới khi tích nhỏ hơn e^(−λ). Với λ lớn, e^(−λ) quá nhỏ cho máy tính, nên mình chia λ thành các phần ≤ 30 rồi cộng lại (tổng các biến Poisson vẫn là Poisson).
5. `pickCumulative(cum)`: chọn một phần tử theo trọng số bằng tìm kiếm nhị phân trên mảng cộng dồn. Dùng để chọn agent nào có nhu cầu in.

---

## 3. `src/sim/agents.js`: sinh viên giả lập

### 3.1 Sinh agent (`createAgents`)
Với mỗi agent i (mặc định 3000):
1. Chọn ngẫu nhiên 1 persona trong `personas.json`.
2. Lấy các thuộc tính của persona và **nhân thêm nhiễu lognormal** (trung bình 1, sigma 0.25): `pagesPerMonth`, `budget`, `maxPricePerPage`, `patienceMinutes`. `techLevel` được cộng −1, 0 hoặc +1. Khoảng 10% agent được đổi `housing` ngẫu nhiên. Nhờ vậy không agent nào là bản sao y nguyên của persona.
3. `aware` (đã biết kiosk chưa) = true với xác suất `initialAwareness`.
4. `memory = 0`: "ấn tượng" về kiosk, thay đổi theo trải nghiệm.

**Trọng số agent (theo câu 2 bạn đã đồng ý):** mỗi agent đại diện cho `catchment / numAgents` sinh viên. Ví dụ 3000/1000 = 3, nên agent đó sinh nhu cầu in nhanh gấp 3 lần. Như vậy giảm số agent cho nhanh mà tổng nhu cầu không đổi.

### 3.2 Quyết định: kiosk, tiệm, hay bỏ không in (utility + multinomial logit)

Mỗi lựa chọn có một điểm **utility** (độ "đáng chọn"). Điểm càng cao thì càng dễ được chọn.

```
U_kiosk = ascKiosk ± 0.5 (wouldUse của persona)
        + 2.0 × (1 − giáKiosk / maxPrice)            ← rẻ so với mức chấp nhận thì +
        − 4.0 × max(0, giáKiosk / maxPrice − 1)      ← vượt mức chấp nhận thì phạt nặng
        − 1.0 × phútĐiBộTớiKiosk / 10
        − 2.0 × thờiGianChờƯớcTính / patience
        + 0.3 × (techLevel − 3)                      ← rành công nghệ thì thích quét QR
        + memory                                      ← trải nghiệm trước
        − 1.0 × đãTiêuThángNày / budget

U_tiệm  = 0.3 (thói quen)
        + cùng công thức giá & đi bộ với số của tiệm
        − 2.0 × 8 phút / patience − 1.0 × đãTiêu / budget
        (bị loại nếu tiệm đóng cửa: trước 7h hoặc từ 21h)

U_bỏ    = −1.5   (tuần thi: −1.5 − 1.5 = −3, vì không in thì hậu quả lớn)
```

Chuyển điểm thành xác suất bằng **softmax**: `P(x) = e^U(x) / (e^U_kiosk + e^U_tiệm + e^U_bỏ)`. Sau đó rút một số ngẫu nhiên để chọn.

Vì sao không chọn thẳng phương án điểm cao nhất? Vì người thật không tối ưu tuyệt đối. Softmax cho phép phương án kém hơn một chút vẫn có cơ hội được chọn.

Các trường hợp đặc biệt:
- Agent **chưa biết** kiosk (`aware = false`): kiosk không có trong danh sách lựa chọn.
- Máy **đang dừng** (kẹt giấy, hết giấy): kiosk cũng bị loại, vì trang web của trạm hiện trạng thái máy. Engine ước tính doanh thu mất bằng `P(chọn kiosk nếu máy chạy) × giá trị lượt in`.
- `perceivedWait`: hàng chờ thật nhân với nhiễu (sigma 0.4), vì người ta hay đoán sai độ dài hàng.

Hàm `explain()` sinh **lý do bằng tiếng Việt** (dùng cho nhật ký agent và mục "lý do bỏ đi phổ biến nhất").

### 3.3 Độ hài lòng mỗi lượt dùng kiosk (0-10)

```
S = 10
  − 3 × min(1, chờ / patience)                            ← chờ lâu
  − min(4, 8 × max(0, giá / maxPrice − 0.5))              ← giá ≤ 50% mức chấp nhận thì không trừ;
                                                            bằng mức chấp nhận thì −4
  − 4 nếu kẹt giấy | − 3 nếu lỗi mạng | − 3 nếu hết giấy giữa chừng
  + 1 nếu tiệm đã đóng (kiosk "cứu" buổi tối)
→ kẹp vào [0, 10]. Ai bỏ về vì chờ quá lâu: S = 2.
```

### 3.4 Trí nhớ và truyền miệng (`updateMemory`)
- Trải nghiệm **xấu** (có sự cố hoặc S < 5): `memory += ln(1 − 0.3)`. Vì memory được cộng vào utility, "cơ hội" chọn kiosk lần sau bị nhân với 0,7. Đây chính là `badExperienceReturnPenalty`.
- Trải nghiệm **tốt** (S ≥ 7): `memory += ln(1 + 0.1)` (nhân 1,1). Thêm vào đó, với xác suất `wordOfMouthFactor` = 5%, một người bạn ngẫu nhiên chưa biết kiosk sẽ được rủ, tức chuyển sang `aware = true`.
- `memory` được kẹp trong [−3, 1], để một lần tệ không xoá hẳn khách và một lần tốt không làm khách nghiện.

---

## 4. `src/sim/engine.js`: động cơ mô phỏng

### 4.1 Lịch (`buildCalendar`)
Mỗi ngày từ 01/09/2026 trong `simMonths` tháng có hệ số:
`demandFactor = seasonality(tháng) × (tuần thi ? 2.5 : 1) × dowFactor(thứ)`.

### 4.2 Event-based: chỉ sinh "sự kiện cần in"
Engine **không** duyệt từng sinh viên mỗi phút, vì như vậy mỗi năm là 3000 × 525.600 bước. Thay vào đó, mỗi ngày làm như sau:
1. `lambda_d = lambdaBase × demandFactor`.
   - Đơn giản: `lambdaBase = catchment × adoption × pagesPerUser / avgPagesPerJob / 30`.
   - Agent: `lambdaBase = Σ_i (pagesPerMonth_i / avgPagesPerJob / 30 × trọngSố)`.
2. Sinh giờ đến theo `hourlyShape` bằng mẹo **time-rescaling**:
   - Rải các điểm cách nhau theo phân phối mũ Exp(1) trên đoạn [0, λ].
   - Ánh xạ từng điểm ngược ra giờ trong ngày qua "nhu cầu cộng dồn theo giờ".
   - Kết quả: số lượt ~ Poisson(λ), giờ đến tuân theo hourlyShape, và **đã được sắp xếp sẵn**. Không cần sort, nên nhanh hơn. Đây là cách giúp đạt tiêu chí #4.
3. Với mỗi lượt: số trang ~ lognormal (làm tròn, tối thiểu 1), 10% là in màu.
   - Đơn giản: người đến luôn muốn in ở kiosk.
   - Agent: chọn agent theo trọng số nhu cầu, rồi agent quyết định như mục 3.2.

### 4.3 Hàng đợi FIFO và sự cố (`serve`)
Máy giữ 2 mốc thời gian: `freeAt` (máy rảnh lúc nào) và `downUntil` (máy dừng tới lúc nào).
1. Bắt đầu in lúc `start = max(giờĐến, freeAt)`, nên `chờ = start − giờĐến`.
2. Nếu chờ > patience: **bỏ về** trước khi trả tiền (đếm "bỏ vì chờ lâu").
3. Trả tiền. Với xác suất 1% **lỗi mạng**: hoàn 100%, không in.
4. Số trang in được = min(số trang, giấy còn, mực còn). Nếu thiếu thì là "hết giấy giữa chừng".
5. Với xác suất 2% **kẹt giấy** ở một trang ngẫu nhiên k: chỉ in được k−1 trang, máy dừng `jamDowntimeHours`.
6. Thời gian in = trang × 3 giây, nên `freeAt = start + thời gian in`.
7. Hết giấy hoặc mực: máy dừng `refillDelayHours` = 8 giờ, sau đó nạp đầy.
8. **Hoàn đúng tiền số trang chưa in**: `refund = (trang − đãIn) × đơnGiá`. Doanh thu chỉ tính trang đã in.

### 4.4 Tiền (quy tắc 8-9)
- Mỗi tháng: `lãi = doanh thu − 350 × trang đã in − 5.000.000 − doanh thu × revenueShare`.
- `lãi tích luỹ` được cộng dồn qua các tháng. **Tháng hoàn vốn** là tháng đầu tiên lãi tích luỹ ≥ 75.000.000.
- Nếu hết thời gian mô phỏng mà chưa hoàn vốn: ngoại suy bằng lãi trung bình 12 tháng cuối (đủ cả mùa thi, Tết, hè) và gắn cờ `paybackEstimated` để giao diện ghi "ước tính". Nếu lãi trung bình ≤ 0 thì ghi "không hoàn vốn".

### 4.5 Monte Carlo (`runMonteCarlo`)
Chạy R lần với seed `seed + k × 7919` (k = 0..R−1), rồi lấy P10/P50/P90 của từng chỉ số. **Xác suất lỗ** = tỷ lệ số lần chạy có lãi ròng trung bình/tháng ≤ 0. Hàm còn trả về dải P10-P90 của lãi tích luỹ theo tháng (cho biểu đồ ở GĐ2) và histogram tháng hoàn vốn.

---

## 5. `src/sim/feasibility.js`: thẻ khả thi

- **Đỏ**: P50 hoàn vốn > 48 tháng **hoặc** xác suất lỗ > 30%.
- **Xanh**: P50 hoàn vốn ≤ 24 tháng **và** hài lòng ≥ 6.
- **Vàng**: các trường hợp còn lại.

Kèm 3 câu sinh từ template: (1) hoàn vốn, (2) xác suất lỗ và lãi/tháng, (3) hài lòng, tỷ lệ bỏ về, doanh thu mất do sự cố.
