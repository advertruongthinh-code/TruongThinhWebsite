---
version: 1
slug: "src-admin-index-html"
primary_target: "src/admin/index.html"
related_targets: ["route:/admin"]
---

# Surface brief: CMS admin

Editor ở `cms.truongthinhads.vn/admin/`, nguồn `src/admin/`. Brief này định hướng UI/UX cho mọi việc
giao diện admin sau khi chuyển sang React (card ops #16); đợt chuyển React giữ nguyên giao diện và hành vi.
Hành vi hiện tại ở [CMS editor](../../docs/specs/cms-editor.md) và [dock](../../docs/specs/cms-dock.md); spec thắng
khi lệch, đổi hành vi thì sửa spec trong cùng PR. Phỏng vấn owner 2026-12-01.

## Visitor mode

**Operate.** Người dùng cần làm xong một việc nội dung: đăng, sửa, sắp xếp rồi phát hành, không phải đoán bước tiếp theo.

## Audience and job

- Nhân viên văn phòng: vài lần mỗi tuần, không rành kỹ thuật; đăng công trình, sửa chữ, thay ảnh.
- Owner: dùng sâu, chỉnh bố cục trang, quản lý tài khoản và phát hành.
- Panel và lệnh hiện theo vai trò tài khoản: ai không được làm việc gì thì không thấy việc đó. Giao diện gọn nhờ
  quyền, không nhờ chế độ "đơn giản" riêng.
- Thành công: nhân viên tự đăng hoặc sửa một công trình từ đầu tới cuối, lúc nào cũng thấy đã lưu chưa, staging và
  site chính đang ở trạng thái nào.

## Direction

- **Khung:** cấu trúc IDE như VS Code (dải icon, nhóm mép, tab, phím tắt, thanh trạng thái), tinh gọn như Claude app
  trên PC: ít viền, ít chrome, ít chữ thừa. Workspace là vùng thao tác chính và chiếm phần lớn màn hình.
- **Thương hiệu:** chỉ ở chi tiết nhỏ (font, một accent cho hành động chính). Không mang nhịp editorial, chữ lớn của
  site public; token admin tách khỏi Design System public.
- **Mô hình làm việc:** Trang (danh sách trang, bản ghi) tới Thành phần (cây thành phần của trang đang mở, kiểu
  layers) tới Vùng editor tới Thuộc tính (của thành phần đang chọn).
- **Vùng editor** thay tên "Xem trước": là nơi sửa trực tiếp, không chỉ để xem. Sửa chữ tại chỗ, kéo thả đổi nội
  dung, kéo thả đổi vị trí; bấm một nội dung thì panel Thuộc tính hiện thuộc tính của nó và cây Thành phần đánh dấu
  cùng mục. Đổi cỡ điện thoại, tablet, PC ngay trong vùng editor để kiểm responsive.
- **Thông tin theo luồng quyết định:** mỗi panel gom nhóm, có badge (trạng thái, số lượng, thiếu gì), nói rõ nhóm đó
  phục vụ việc gì. Xếp theo thứ tự cái gì quyết định cái gì: chọn thứ quyết định trước (ví dụ số media khóa layout,
  [nội dung CMS R5](../../docs/specs/cms-content.md#r5-layout-khóa-theo-số-media)), trường phụ thuộc hiện sau. Không
  hiện trường không phục vụ bước đang làm.

## Anti-goals

- Panel liệt kê quá nhiều thứ ngang hàng, không gom nhóm, không badge, không rõ để làm gì (lỗi của panel Thuộc tính
  hiện tại).
- Modal chặn workspace; thao tác nằm inline hoặc trong panel.
- Bố cục nhảy, giật: panel tự đổi chỗ, vùng editor nhấp nháy khi tải lại, animation rườm rà.
- Soạn trên điện thoại, tablet.

## States and ranges

- Lưu: chưa lưu, đang lưu, đã lưu, xung đột ([editor R8](../../docs/specs/cms-editor.md#r8-nháp-lưu-và-xung-đột)).
- Phát hành: đang dựng, lỗi, đã lên staging, đã lên site chính.
- Chọn: không chọn gì (Thuộc tính hướng dẫn bấm vào vùng editor), chọn một thành phần, thành phần bị khóa.
- Vai trò: owner thấy đủ; nhân viên không thấy Tài khoản và lệnh ngoài quyền.
- Workspace trống, lần đầu dùng CMS, 403 tài khoản chưa mở.

## Constraints

- Chỉ PC/laptop ([editor R1](../../docs/specs/cms-editor.md#r1-khung-làm-việc)); giữ mọi phím tắt, một bảng phím.
- React + `DockviewReact`, logic dock là module TypeScript riêng (card ops #16).
- Bố cục, nháp, theme đã lưu phải đọc lại được.

## Open decisions

Cần owner chốt trong spec trước khi code, không tự quyết khi build:

- Panel nào ẩn với nhân viên: [editor R1](../../docs/specs/cms-editor.md#r1-khung-làm-việc) hiện ghi mọi panel trừ
  Tài khoản "Mọi người thấy".
- Tên mới của panel "Xem trước" (Editor hay tên khác) và đổi tên trong spec, e2e.
- Panel Thành phần là panel mới: nằm ở mép nào, chung nhóm với Nội dung hay tách.
- Kéo thả đổi vị trí áp cho khối nào; khối khóa theo số media có kéo được không.

## Chú thích thuật ngữ

- **Surface brief**: chiến lược riêng của một nhóm route cho Impeccable.
- **Operate**: chế độ Impeccable cho công cụ, người dùng đến để làm xong việc.
- **Workspace**: vùng giữa của dock, chứa panel chính.
- **Nhóm mép**: nhóm panel phụ ở mép trái, phải, dưới của dock.
- **Badge**: nhãn nhỏ báo trạng thái hoặc số lượng.
- **Layers**: cây thành phần của trang, chọn một mục là chọn thành phần tương ứng.
