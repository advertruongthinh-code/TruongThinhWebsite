---
version: 1
slug: "src-admin-index-html"
primary_target: "src/admin/index.html"
related_targets: []
---

# Surface brief: CMS admin

Editor ở gốc `cms.truongthinhads.vn/`, nguồn `src/admin/`. Brief này định hướng UI/UX cho các việc giao diện
admin sau đợt chuyển sang React; đợt chuyển đó giữ nguyên giao diện và hành vi. Hành vi hiện tại ở
[CMS editor](../../docs/designs/cms/cms-editor.md) và [dock](../../docs/designs/cms/cms-dock.md); spec thắng khi lệch. Mỗi điểm
định hướng dưới đây lệch spec phải được owner chốt trong spec trước khi code ([Open decisions](#open-decisions)).
Nguồn: phỏng vấn owner 2026-12-01.

## Visitor mode

**Operate.** Người dùng cần làm xong một việc nội dung: đăng, sửa, sắp xếp rồi phát hành, không phải đoán bước tiếp theo.

## Audience and job

- Nhân viên văn phòng: vài lần mỗi tuần, không rành kỹ thuật; đăng công trình, sửa chữ, thay ảnh.
- Owner: dùng sâu, chỉnh bố cục trang, quản lý tài khoản và phát hành.
- Định hướng: panel và lệnh hiện theo vai trò tài khoản, ai không được làm việc gì thì không thấy việc đó. Giao
  diện gọn nhờ quyền, không nhờ chế độ "đơn giản" riêng.
- Thành công: nhân viên tự đăng hoặc sửa một công trình từ đầu tới cuối, lúc nào cũng thấy đã lưu chưa, staging và
  site chính đang ở trạng thái nào.

## Direction

- **Khung:** cấu trúc IDE như VS Code (dải icon, nhóm mép, tab, phím tắt, thanh trạng thái), tinh gọn như Claude app
  trên PC: ít viền, ít chrome, ít chữ thừa. Workspace là vùng thao tác chính và chiếm phần lớn màn hình.
- **Thương hiệu:** không mang nhịp editorial, chữ lớn của site public; admin không dùng Design System public
  ([editor UI](../../docs/designs/cms/cms-editor.md#ui): chữ hệ thống, một màu nhấn).
- **Mô hình làm việc:** Trang (danh sách trang, bản ghi) tới Thành phần (cây thành phần của trang đang mở) tới Vùng
  editor tới Thuộc tính (của thành phần đang chọn).
- **Vùng editor** thay vai trò panel "Xem trước": nơi sửa trực tiếp, không chỉ để xem. Sửa chữ tại chỗ, kéo thả đổi
  nội dung, kéo thả đổi vị trí; bấm một nội dung thì Thuộc tính hiện thuộc tính của nó và cây Thành phần đánh dấu
  cùng mục. Đổi cỡ điện thoại, tablet, PC ngay trong vùng editor để kiểm responsive.
- **Thông tin theo luồng quyết định:** mỗi panel gom nhóm, có badge (trạng thái, số lượng, thiếu gì), nói rõ nhóm đó
  phục vụ việc gì. Xếp theo thứ tự cái gì quyết định cái gì: thứ quyết định đứng trước (ví dụ số media khóa layout,
  [nội dung CMS R5](../../docs/designs/cms/cms-content.md#r5-layout-khóa-theo-số-media)), trường phụ thuộc hiện sau. Không
  hiện trường không phục vụ bước đang làm.

Direction contract (THESIS, OWN-WORLD, STORY, FIRST VIEWPORT, FORM, FINISH) chưa viết: lập khi Open decisions đã chốt
và trước lần build UI đầu tiên theo brief này.

## Anti-goals

- Panel liệt kê quá nhiều thứ ngang hàng, không gom nhóm, không badge, không rõ để làm gì (lỗi của panel Thuộc tính
  hiện tại).
- Modal cho việc soạn: soạn, chọn, sửa thuộc tính nằm inline hoặc trong panel. Hộp thoại chỉ còn ở chỗ spec đòi:
  xác nhận việc khó lùi (phát hành, thùng rác, đăng xuất) và xung đột 409
  ([editor R8](../../docs/designs/cms/cms-editor.md#r8-nháp-lưu-và-xung-đột)).
- Bố cục nhảy, giật: panel tự đổi chỗ, vùng editor nhấp nháy khi tải lại, animation rườm rà.
- Soạn trên điện thoại, tablet.

## States and ranges

Mỗi trạng thái cần thể hiện rõ, không ẩn sau thao tác thêm; danh sách đủ ở spec, brief không chép:

- Lưu, nháp, xung đột, lỗi trường, mất mạng: [editor R8](../../docs/designs/cms/cms-editor.md#r8-nháp-lưu-và-xung-đột).
- Dựng và phát hành staging, site chính:
  [editor vận hành R1](../../docs/designs/cms/cms-editor-ops.md#r1-trạng-thái-staging-và-site-chính).
- Chọn: không chọn gì (Thuộc tính hướng dẫn bấm vào vùng editor), chọn một thành phần, thành phần bị khóa.
- Workspace trống, lần đầu dùng CMS, tài khoản chưa mở (403).

## Constraints

- Chỉ PC/laptop ([editor R1](../../docs/designs/cms/cms-editor.md#r1-khung-làm-việc)).
- Phím tắt theo [tài khoản CMS R6](../../docs/designs/cms/cms-account.md#r6-phím-tắt).
- Stack: kế hoạch chuyển React + `DockviewReact` ở card ops #16, chưa vào spec; khi PR React sửa
  `docs/architecture.md` và `cms-editor.md` thì spec là nguồn.

## Open decisions

Cần owner chốt trong spec trước khi code, không tự quyết khi build:

- Panel nào ẩn với nhân viên: bảng panel ở [editor R1](../../docs/designs/cms/cms-editor.md#r1-khung-làm-việc) hiện ghi mọi
  panel "Mọi người"; chỉ phần Tài khoản trong Cài đặt là riêng owner.
- Tên mới của panel "Xem trước" và đổi tên trong spec, e2e.
- Panel Thành phần là panel mới: nằm ở mép nào, chung nhóm với Nội dung hay tách.
- Kéo thả đổi vị trí khối: [nội dung CMS R5](../../docs/designs/cms/cms-content.md#r5-layout-khóa-theo-số-media) hiện cấm
  thêm, bớt, đổi thứ tự khối; phải sửa R5 trước, rồi mới chọn khối nào kéo được.
- Font và màu nhấn: đã chốt ở [CMS design system](../../docs/designs/cms/cms-ui-system.md): chữ hệ thống, một màu nhấn
  thương hiệu. Sửa chữ tại chỗ, panel Thành phần và thanh trạng thái để đợt sau (owner 2026-12-14).

## Chú thích thuật ngữ

- **Surface brief**: chiến lược riêng của một nhóm route cho Impeccable.
- **Operate**: chế độ Impeccable cho công cụ, người dùng đến để làm xong việc.
- **Direction contract**: sáu khối định hướng Impeccable phải có trước khi build.
- **IDE**: môi trường soạn thảo như VS Code: dải icon, panel, tab, phím tắt.
- **Chrome**: phần khung giao diện không phải nội dung (thanh, viền, nút).
- **Workspace**: vùng giữa của dock, chứa panel chính.
- **Nhóm mép**: nhóm panel phụ ở mép trái, phải, dưới của dock.
- **Thành phần**: một khối hoặc phần tử nội dung trong trang; cây Thành phần liệt kê chúng theo thứ bậc.
- **Vùng editor**: vùng hiện trang thật để sửa trực tiếp.
- **Badge**: nhãn nhỏ báo trạng thái hoặc số lượng.
- **Inline**: thao tác ngay tại chỗ, không mở hộp thoại.
- **Accent**: màu nhấn cho hành động chính.
