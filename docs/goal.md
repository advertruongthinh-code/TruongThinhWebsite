---
title: Mục tiêu dự án và trạng thái
type: project
status: living
updated: 2026-11-30
related_docs:
  - ../PRODUCT.md
  - architecture.md
  - specs/static-release.md
  - specs/cms.md
---

# Mục tiêu dự án và trạng thái

## Mục tiêu

Xây dựng và vận hành website fullstack song ngữ VI/EN cho thương hiệu
**Nội thất, Quảng Cáo Trường Thịnh**, có hệ thống CMS để owner tự đăng nội dung.

Website là kênh thương hiệu và tạo lead: giới thiệu ba năng lực ngang hàng (nhà
ở, kinh doanh, sản phẩm quảng cáo), quy trình Khảo sát, Tư vấn, Sản xuất, Lắp
đặt, bằng chứng công trình thật, rồi dẫn khách sang Zalo hoặc đặt lịch khảo sát.
Product truth nằm ở [PRODUCT.md](../PRODUCT.md).

## Nguyên tắc hạ tầng

Ưu tiên stack free hoặc phí thấp. Provider đã chốt: Cloudflare Workers static
assets cho public, admin Worker sau Access, D1, R2
([spec CMS](specs/cms.md#r1-ranh-giới-public-và-admin), owner 2026-11-15).

Static route luôn là fallback và rollback path; CMS lỗi không được làm mất trang
public.

## Trạng thái hiện tại

| Phần | Trạng thái | Phạm vi | Nguồn chuẩn |
| --- | --- | --- | --- |
| Site public | Đang chạy ở `https://truongthinhads.vn` | Output tĩnh VI/EN trên Workers static assets, GitHub Actions dựng (staging lấy bản chụp D1 khi `CMS_SNAPSHOT_URL` có giá trị, site thật dựng từ repo); chỉ `/api/*` (tìm kiếm) chạy Worker script; trang không đọc D1, Access hay CMS secret | [Static release](specs/static-release.md) |
| CMS | Đang chạy, còn phát triển | Admin Worker `truong-thinh-admin` ở `cms.truongthinhads.vn` sau Access, D1, R2, Cron dựng lại staging sau khi đăng | [Spec CMS](specs/cms.md) |

Quyết định cũ "phát hành chính thức chỉ sau khi admin và nhân viên CRUD được nội dung" (owner 2026-10-18) đã qua:
site đã phát hành, CMS đang chạy; bản tĩnh vẫn là fallback và rollback.

Việc còn mở (owner kiểm nhận giao diện, fact chưa xác minh) được issue ghim Trạng thái website trong repo ops ([`TruongThinhWebsite-ops`](https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues)) theo dõi; không lặp lại ở đây.

## Việc CMS còn mở

Mỗi slice CMS còn lại vẫn cần owner duyệt ([spec CMS](specs/cms.md#gate-còn-mở)). Không suy quyền deploy,
nối Wrangler mới hoặc đổi domain từ tài liệu này.

## Chi phí tham khảo (kiểm 2026-10-03)

Số liệu từ trang giá chính thức; kiểm lại trước khi dùng cho quyết định.

| Dịch vụ | Gói free | Ghi chú |
| --- | --- | --- |
| Workers | 100k request/ngày; file tĩnh miễn phí | Free giới hạn 10 ms CPU mỗi lượt; Workers Paid 5 USD/tháng |
| D1 | 5 GB, 5 triệu lượt đọc, 100k lượt ghi mỗi ngày | Vượt free tính theo usage |
| R2 | 10 GB, egress luôn miễn phí | Vượt free 0,015 USD/GB-tháng |

Các hướng đã xem và không chọn cho CMS: Supabase free tự pause sau một tuần
không hoạt động; Vercel Hobby chỉ cho dùng phi thương mại; Netlify không có
database và storage tích hợp.

## Chú thích thuật ngữ

- **Fallback/rollback**: đường quay về output tĩnh khi phần dynamic lỗi.
- **Revalidate**: kiểm lại với nguồn chính thức tại thời điểm quyết định.
