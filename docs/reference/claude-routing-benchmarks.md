# Claude routing benchmarks

Số đo làm căn cứ cho [Model routing, Claude](../operations/agent-rule-model-routing.md#căn-cứ-số-liệu); rule ở đó thắng nếu khác.

Lấy lại 2026-11-30 trên họ model 5.5 (Opus, Sonnet, Haiku) và Fable 5.2. AA đổi thang sang Intelligence Index v5.0.2 (9 bài test mới), nên điểm không so được với bảng v4.3.2 lấy 2026-10-19; chỉ so thứ tự giữa các mức trong cùng bảng.

## Ma trận Intelligence Index và chi phí

Nguồn: [Artificial Analysis](https://artificialanalysis.ai/models) (trang từng model, ví dụ [Opus 5.5](https://artificialanalysis.ai/models/claude-opus-5-5)), Intelligence Index v5.0.2, cột Cost per Task (USD mỗi task của Index), lấy 2026-11-30. USD theo giá niêm yết Anthropic. Pareto là không có mức nào điểm cao hơn mà rẻ hơn.

| Model, effort | Index | USD/task | Pareto |
| --- | --- | --- | --- |
| haiku low | 18.6 | 0.04 | có |
| haiku medium | 24.6 | 0.09 | có |
| haiku high | 30.0 | 0.16 | có |
| haiku xhigh | 34.6 | 0.25 | có |
| haiku max | 36.5 | 0.41 | có |
| sonnet low | 25.6 | 0.51 | không, thua haiku high |
| sonnet medium | 30.9 | 0.78 | không, thua haiku xhigh |
| opus low | 34.8 | 0.98 | không, thua haiku max |
| sonnet high | 41.5 | 1.64 | có |
| opus medium | 48.3 | 2.45 | có |
| opus high | 51.8 | 3.46 | có |
| sonnet xhigh | 49.9 | 4.09 | không, thua opus high |
| opus xhigh | 57.5 | 6.05 | có |
| sonnet max | 54.7 | 10.02 | không, thua opus xhigh |
| opus max | 59.1 | 10.04 | có |

Tập Pareto giống lần đo 2026-10-19. Fable 5.2 (chặn trong routing tự động, chỉ ghi để tham chiếu): low 53.9 / 3.10, medium 56.3 / 3.80, high 61.9 / 9.08, xhigh 62.2 / 14.83, max 64.8 / 26.54.

Giới hạn: Index là điểm tổng quát, không đo vision hay agent code trong repo này. Giá haiku tăng 5 lần khi prompt trên 100k token và AA chưa tính bậc này, nên haiku chỉ rẻ khi context ngắn. Mức hao usage limit gói Max được giả định tỷ lệ với giá niêm yết.

## Đối chiếu LiveBench theo Category

Nguồn: [LiveBench 2.0](https://livebench.ai/), release 20261106 (`table.csv`, `cost.csv`, `notes.json` trong `livebench.ai/data/20261106/`), lấy 2026-11-30. Mỗi model chạy effort cao nhất nó hỗ trợ (Fable 5.2 ở xhigh vì max điểm tổng thấp hơn), nên bảng này chọn model theo loại job; effort vẫn theo ma trận Pareto ở trên (áp vào từng effort là suy luận). Ô: điểm / USD mỗi task (tổng chi phí của suite chia số task).

| Category | opus | sonnet | haiku | Model có lợi |
| --- | --- | --- | --- | --- |
| Coding | 87.1 / 8.61 | 77.2 / 6.26 | 77.6 / 1.17 | opus; sonnet không hơn haiku |
| Design | 83.3 / 5.75 | 81.3 / 5.02 | 79.3 / 0.66 | haiku cho việc nhỏ, opus khi cần chất lượng |
| Long Agentic | 72.8 / 83.92 | 62.5 / 69.89 | 47.9 / 16.25 | opus; không dùng haiku |
| Browser Use | 88.4 / 15.19 | 89.3 / 9.10 | 69.5 / 0.62 | sonnet: điểm cao nhất, rẻ hơn opus; haiku tụt 20 điểm |
| Research | 88.9 / 9.11 | 88.0 / 9.04 | 84.3 / 2.03 | opus; sonnet gần ngang |
| Data Analysis | 80.3 / 0.81 | 59.5 / 0.53 | 53.1 / 0.03 | opus; hai model kia kém xa |
| Reasoning | 92.2 / 0.25 | 91.6 / 0.21 | 82.4 / 0.02 | haiku cho việc ngắn, opus cho việc nặng |

Fable 5.2 xhigh (tham chiếu): Coding 79.2, Design 85.1, Long Agentic 82.9, Browser Use 86.9, Research 94.5, Data Analysis 81.5, Reasoning 88.8.

Đổi so với release 20261014: haiku không còn dẫn Browser Use (88.0 xuống 69.5, sonnet 89.3 dẫn); khoảng cách Coding giữa opus và sonnet nới từ 1.6 lên 9.9 điểm. Suy luận giữ nguyên: sonnet chỉ có lợi ở effort high, nơi AA đo nó rẻ hơn opus medium; nếu sonnet high bị chê thì lên opus thay vì tăng effort sonnet. Bản [v1](https://livebench.ai/v1/) (2026-06-25) cho thấy xhigh không kém max (sonnet 78.2 so với 75.8, haiku 72.9 so với 68.4), nên max không phải mặc định.

## Kết luận dùng trong rule

Dời từ [model routing](../operations/agent-rule-model-routing.md#căn-cứ-số-liệu) (plan T26) để module dưới ngân sách byte.

- Mặc định chọn mức nằm trên Pareto của ma trận AA v5.0.2 (điểm cao hơn thì đắt hơn); `sonnet low`, `sonnet medium`, `opus low`, `sonnet xhigh`, `sonnet max` ngoài Pareto. Mức ngoài Pareto vẫn được phép khi brief ghi lý do.
- Theo Category LiveBench 20261106: opus cho Coding, Long Agentic, Research, Data Analysis; sonnet cho Browser Use (89.3, opus 88.4, haiku 69.5); haiku cho việc ngắn (Reasoning, Design nhỏ). Sonnet chỉ có lợi ở effort high; sonnet high bị chê thì lên opus thay vì tăng effort sonnet. Max không phải mặc định (LiveBench v1: xhigh không kém max).
- Giá haiku tăng 5 lần khi prompt trên 100K token: haiku chỉ cho context ngắn.

## Chú thích thuật ngữ

- **Pareto**: không có mức nào điểm cao hơn mà rẻ hơn.
- **Category**: nhóm bài test của LiveBench theo loại job.
