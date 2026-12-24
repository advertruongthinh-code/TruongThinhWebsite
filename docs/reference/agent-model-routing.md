---
title: Điểm và quota của model dùng trong routing
type: reference
status: living
updated: 2026-12-24
---

# Điểm và quota của model dùng trong routing

Số liệu để chọn model và effort; rule áp dụng nằm ở [AGENTS.md mục Routing](../../AGENTS.md#routing). Chỉ cần đọc khi sửa routing. Đổi số làm đổi lựa chọn thì sửa `AGENTS.md` cùng PR.

## Điểm theo effort

Lấy ngày 2026-12-22 (Sonnet 2026-12-24), mỗi ô xếp theo thứ tự effort ở cột đầu, `-` là chưa lấy được:

| Model (effort) | AA | Phút | $ | Eng | Strat | TB | CB | FC |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Opus 5.6 (max/xhigh/high/medium/low) | 65/62/61/59/59 | 26.1/8.8/5.7/4.6/4.2 | 11.56/3.48/2.20/1.62/1.44 | 69/67/66/64/64 | 74/70/69/68/66 | 73/69/68/66/65 | 64/61/61/59/59 | 56/58/56/56/56 |
| Sonnet 5.6 (max/xhigh/high/medium/low) | 59/57/54/49/46 | 21.9/10.2/5.9/3.5/2.7 | 7.96/-/-/-/- | 64/61/59/54/51 | 68/66/65/61/60 | 63/62/57/52/46 | 59/57/54/51/49 | -/52/-/-/- |
| GPT-6.2 Sol (max/xhigh/high/medium/low) | 54/52/51/48/36 | 11.3/6.7/5.8/4.1/2.1 | 1.14/0.73/0.65/0.47/0.22 | 57/55/54/51/40 | 59/58/57/55/46 | 60/55/58/54/38 | 57/54/53/51/38 | 44/40/40/38/33 |
| Gemini 4 Neon (xhigh/high/medium/low) | 59/57/51/39 | 20.1/13.5/7.5/3.5 | 7.52/4.39/2.18/1.02 | 63/61/56/46 | 68/66/61/54 | 65/64/55/33 | 65/64/58/46 | 45/46/38/27 |
| Gemini Helium (xhigh/high/medium/low) | 55/50/40/25 | 11.5/6.6/3.1/1.1 | 3.80/2.28/0.91/0.21 | 59/55/47/34 | 66/62/56/47 | 62/58/39/10 | 57/55/45/29 | 37/33/22/8 |

| LB | Tổng | Agentic | Design | Coding | Browser | Data | Research | Reasoning |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Opus 5.6 | 87.4 | 80.0 | 83.8 | 88.5 | 97.4 | 84.9 | 93.4 | 92.1 |
| GPT-6.2 Sol | 80.0 | 63.6 | 83.8 | 77.8 | 88.2 | 81.1 | 90.1 | 90.6 |
| Gemini 4 Neon | 85.7 | 82.6 | 81.7 | 79.0 | 95.6 | 85.3 | 94.5 | 89.6 |
| Gemini Helium | 80.9 | 72.0 | 76.0 | 73.8 | 96.1 | 81.9 | 91.4 | 90.2 |

- AA: [Artificial Analysis](https://artificialanalysis.ai/) Intelligence Index v5.1; Phút, $: thời gian, chi phí một task; Eng, Strat: Engineering, Strategy & Ops Index; TB: Terminal-Bench 4.1. Trang chỉ vẽ mức cao nhất, đủ mức nằm trong dữ liệu trang từng model.
- CB: [CursorBench 4.1](https://cursor.com/cursorbench), sửa code nhiều file. FC: [FrontierCode 2.0](https://cognition.com/frontiercode) (All reasoning levels), code đạt mức maintainer chịu gộp.
- LB: [LiveBench 2.0](https://livebench.ai/) bản 2026-12-16, chỉ chấm mức cao nhất (Opus, Sol `max`; Helium, Neon `xhigh`); chưa lấy được điểm Sonnet 5.6.

## Cách đọc

- Code theo FC, CB rồi Eng; UI theo LB Design; QA trình duyệt theo LB Browser; performance theo LB Data; research theo LB Research và tỉ lệ bịa của AA ở `high` (Neon 14%, Helium 16%, Opus 35%, Sol 60%).
- Helium `xhigh` hơn `high` 4 điểm FC với chi phí gần bằng, nhưng vẫn kém Neon `high` 9 điểm nên Neon phải soát.
- Sonnet `xhigh` kém Opus `low` ở AA, CB và FC nên không dùng Sonnet trên `medium`.

## Quota gói Max

Đo ngày 2026-12-24 (card #1769):

- Mỗi lượt đọc cùng 14 file: 4 lượt Opus tăng hạn mức 5 giờ 4%, 8 lượt Sonnet tăng 5%. Sonnet tốn khoảng 0,6 quota Opus cho cùng lượng token. Đồng hồ chỉ hiện số nguyên nên đây là ước lượng.
- Thử 10 việc brief rõ, một lượt mỗi model: Opus `low` và Sonnet `medium` cùng đạt 10/10, token bằng nhau. Mẫu nhỏ, chưa thử việc khó. Sai quá khoảng 40% số việc thì Sonnet hết lợi.
- Mỗi subagent khởi động khoảng 64 nghìn token và ghi mới 33 nghìn kể cả khi cache còn nóng, nên gộp việc nhỏ có lợi.

Cập nhật khi các trang trên đổi phiên bản hoặc thêm model.
