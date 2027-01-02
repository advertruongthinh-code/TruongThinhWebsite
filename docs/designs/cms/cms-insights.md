---
title: Số liệu tìm kiếm trong CMS
status: planned
source: []
tests: []
updated: 2026-12-25
---

# Số liệu tìm kiếm trong CMS

## Mục đích

Owner biết khách tìm gì mà site chưa có mẫu, và mẫu nào được hỏi giá nhiều (owner 2026-12-25). Spec này sở hữu lệnh đọc và panel báo cáo. Việc ghi số liệu, che dữ liệu và thời hạn giữ thuộc
[Từ tìm kiếm tới hỏi giá R6](../site/advertising-inquiry.md#r6-ghi-số-liệu-ẩn-danh). CMS chỉ đọc, không ghi vào kho đó.

## Hành vi

### R1. Lệnh đọc

`GET /api/admin/insights?days=7|30|90` (mặc định 30), chỉ owner gọi được vì câu tìm có thể chứa tên hay địa chỉ của khách. Lệnh chỉ đọc kho `tt_search_site` qua binding Analytics SQL, dùng tham số, không ghép chuỗi.

| Trường trả về | Nội dung |
| --- | --- |
| `totals` | Số lượt tìm; số theo từng kết cục `exact`, `near`, `none`, `error`; số lượt hỏi giá; số lượt hỏi giá từ tìm kiếm |
| `missing` | Tối đa 50 câu có kết cục `near` hoặc `none`, gộp theo câu, kèm số lần, xếp nhiều trước |
| `asks` | Tối đa 50 mã card kèm số lượt hỏi, xếp nhiều trước |

Mọi số lượt tính theo hệ số lấy mẫu của kho, không đếm số dòng. Không trả giờ của từng lượt. `days` ngoài ba giá trị trả 400; kho lỗi trả 502.

```gherkin
Given kho có 3 lượt tìm "bảng hiệu nha khoa" kết cục near trong 30 ngày
When owner gọi insights với days=30
Then missing có một dòng "bảng hiệu nha khoa", 3 lần

Given một nhân viên đã đăng nhập
When gọi insights
Then lệnh bị từ chối như mọi lệnh chỉ dành cho owner
```

### R2. Panel "Số liệu tìm kiếm"

Panel chỉ owner thấy, có ba nút chọn 7, 30, 90 ngày và ba phần của R1. Câu tìm chèn dạng chữ thuần, vì ai cũng gửi được nội dung bất kỳ vào kho. Mã card không còn trong catalog thì bỏ; còn thì hiện tên mẫu và link tới trang mẫu. Chưa có dữ liệu thì ghi
"Chưa có số liệu trong thời gian này"; lệnh trả 502 thì ghi "Chưa đọc được số liệu" kèm nút thử lại. Panel ghi rõ số liệu giữ ba tháng và chỉ để tham khảo.

```gherkin
Given owner mở panel và chọn 30 ngày
When lệnh trả về
Then thấy tổng số lượt, danh sách câu chưa có mẫu đúng và danh sách mẫu được hỏi, không có giờ của từng lượt
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Lệnh | `insights` (`GET`, `owner`) | R1 |
| Cấu hình | `wrangler.toml`: `[analytics]` binding `ANALYTICS` | Đọc Analytics Engine không cần token; cần Wrangler từ 4.145.0 |
| Panel | `insights` | R2, làm tới thì khai báo trong bảng panel của [bố cục CMS](cms-layout.md#r2-panel-chính) |

## UI

Theo [hệ giao diện CMS](cms-ui-system.md); không có component riêng.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R2 | chưa có test |

## Gate còn mở

- Chưa có code. R1 cần nâng bản Wrangler đang ghim trong `package.json`; bản này dùng chung cho deploy site, deploy CMS và rollback, nên là một PR riêng.
- R2 làm theo khung CMS mới ([#1510](https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/1510)); owner đang tạm dừng code CMS.
- Trong lúc chờ, agent đọc kho bằng câu SQL trong README của `src/search` qua tài khoản Cloudflare của owner khi owner hỏi.
