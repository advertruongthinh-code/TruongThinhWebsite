// Version of the CMS and what is new in it, newest first (docs/designs/shared/versioning.md R2). The build number comes from build-info.json.
export const CMS_RELEASES = [
  { v: "0.15", date: "2027-01-02", items: [
    "Bấm một ảnh hero ở Asset thì ảnh đó hiện ở mọi viewport; chọn chỗ khác thì hero chạy tiếp",
    "Ở chế độ Xem, bấm link trong viewport không còn nhảy sang trang khác; Esc và nút Quay lại của trình duyệt cũng vậy",
    "Đang cắt ảnh mà chuyển sang Xem thì phần chưa bấm Xong được bỏ và viewport về chế độ Xem; \"Chỉ ô ảnh\" cắt bỏ phần ảnh ngoài khung nét đứt",
    "Nét nối ở cây Nội dung đều màu; thẻ hiện nhanh ở cạnh trái không còn bị cắt; ảnh đứng không làm lệch lưới Asset",
    "Mục ở panel Chỗ cần sửa đưa thẳng tới ô cần điền; bài vừa tạo được tô sẵn ở cây",
  ] },
  { v: "0.14", date: "2027-01-02", items: [
    "Chuột phải vào một cụm hoặc sản phẩm quảng cáo ở cây Nội dung: Đổi tên, Đưa lên, Đưa xuống, Thêm sản phẩm, Chuyển cụm",
    "Chuyển sản phẩm sang cụm khác thì link cũ tự chuyển tới link mới",
    "Sản phẩm chưa đủ 5 card có dòng báo còn thiếu mấy card mới có trang trên site",
  ] },
  { v: "0.13", date: "2027-01-02", items: [
    "Mở Menu toàn màn hình thì mọi viewport hiện menu đang mở, bấm vào tên mục là gõ sửa được ngay",
    "Bấm một mục của menu trên viewport thì mục đó mở ở Thuộc tính",
    "Ở các trang khác, nút menu của trang mở menu để xem",
  ] },
  { v: "0.12", date: "2027-01-02", items: [
    "Dải công trình trang chủ luôn có 5 công trình; mỗi chỗ chọn được công trình, ảnh của công trình đó và vùng cắt",
    "Logo khách hàng đổi được file; dải logo giữ ít nhất 6 logo",
    "Ảnh hero của trang công trình có Điểm giữ và Chuyển động trên điện thoại như ảnh hero của Trang chủ",
    "Xuống dòng sau dấu câu hoặc trước một chữ lẻ thì có lời nhắc dưới ô chữ, không chặn lưu",
  ] },
  { v: "0.11", date: "2027-01-02", items: [
    "Mô tả của bài News và công trình hiện trên trang, bấm vào là sửa được tại chỗ",
    "Mô tả có nút chữ: Đậm, Nghiêng, Gạch chân, hai kiểu danh sách, Thụt đầu dòng; mô tả card cũng vậy",
    "Tên bài News và công trình có nút Nghiêng, Gạch chân; Google và các danh sách vẫn nhận tên thường",
    "Bấm nút chữ ở một ngôn ngữ thì trang hiện ngay, không chờ ngôn ngữ kia có cùng dấu",
  ] },
  { v: "0.10", date: "2027-01-02", items: [
    "Nút chữ: Đậm, Nghiêng, Gạch chân, Chỉ số trên, Link, hai kiểu danh sách, Không tách dòng; mỗi kiểu chữ có các nút của nó",
    "Nút chữ có ở Thuộc tính và trên thanh viewport lúc đang gõ trên trang; Ctrl+B, Ctrl+I, Ctrl+U cũng được",
    "Link trong chữ của trang chuẩn tới được công trình, bài News và cụm sản phẩm",
  ] },
  { v: "0.09", date: "2027-01-02", items: [
    "Mỗi trang là một dòng ở cây Nội dung; ảnh hero, dải công trình và logo nằm trong trang của chúng",
    "Panel Asset ở mép phải: mọi ảnh và video của trang đang mở, thêm, xếp, gỡ ngay ở đó",
    "Thuộc tính có hai vùng: trên là chỗ đang chọn, dưới là những gì chung của trang; không còn tab",
    "Một lần Lưu cho cả trang, gồm chữ, ảnh hero, dải công trình và logo",
  ] },
  { v: "0.08", date: "2027-01-02", items: [
    "Một thanh công cụ duy nhất ở giữa mép dưới canvas",
    "Bản đồ trang nằm ở mép phải canvas, chỉ để cuộn; ẩn hoặc hiện bằng nút trên thanh",
    "Minimap ở góc dưới bên trái, tự hiện khi có viewport ngoài vùng nhìn; bấm một viewport để tới đó",
  ] },
  { v: "0.07", date: "2027-01-02", items: [
    "Cây Nội dung có đường nối tới từng dòng; mũi tên và icon chung một chỗ",
    "Tên panel mới: Chỗ cần sửa, Tình trạng site, So với site chính, Thư viện media",
    "Mỗi tên một nghĩa: Bài chỉ là bài News, hai nhánh của Công trình là Công trình nhà ở và Công trình kinh doanh, Quảng cáo thành Sản phẩm quảng cáo",
  ] },
  { v: "0.06", date: "2027-01-02", items: [
    "Tab của một trang và các tab Viewport của nó cùng một màu, thu lại hoặc mở ra bằng mũi tên ở đầu tab trang",
    "Tab Viewport tách ra rồi đưa về thì tự vào nhóm của nó, đúng chỗ cũ",
    "Đổi màu nhóm bằng chuột phải ở tab trang, mục Màu; không còn nhóm tab tự tạo",
  ] },
  { v: "0.05", date: "2027-01-02", items: [
    "Xóa hẳn một ảnh hoặc video thì file public của nó cũng bị xóa; site chính còn dùng thì CMS không cho xóa",
  ] },
  { v: "0.04", date: "2027-01-02", items: [
    "Bỏ thay đổi ở danh sách Chưa lưu cũng hỏi lại trước khi bỏ, và trang về bản đã lưu ngay cả khi mất mạng",
    "Bài đã đóng tab khi mở lại dùng cách xếp viewport mới nhất của loại trang đó",
    "Nhấn vào một viewport khi đang chọn nhiều viewport thì chỉ chọn viewport đó",
    "Tài khoản đã khóa mà Cloudflare chưa gỡ được thì cảnh báo còn nguyên sau khi tải lại trang, kèm nút Thử lại",
    "Gửi lại video bị lỗi không tạo thêm ảnh bìa trùng",
  ] },
  { v: "0.03", date: "2026-12-28", items: [
    "Nút Bỏ thay đổi cạnh nút Lưu: đưa bài về bản đã lưu, có hỏi lại trước khi bỏ",
    "Hết chữ Nháp hai nghĩa: mục cây bút chì là Chưa lưu, bộ lọc và nhãn của bài chưa lên site là Chưa đăng",
    "Phím một chữ của canvas (R, N, M, V, L, H, +, -) chạy ở mọi chỗ của CMS, trừ lúc đang gõ chữ",
    "Mỗi viewport giữ chỗ cuộn riêng: chọn một chỗ thì chỉ viewport đang chọn cuộn tới",
    "Cắt ảnh kiểu Chỉ ô ảnh chỉ hiện phần ảnh nằm trong viewport",
  ] },
  { v: "0.02", date: "2026-12-28", items: [
    "Tìm ảnh trong Media bằng câu mô tả hoặc bằng một ảnh",
    "Đổi ảnh xong bấm Cắt ngay thì khung cắt vẫn mở, kể cả khi trang xem trước đang tải lại",
  ] },
  { v: "0.01", date: "2026-12-28", items: ["Hiện số phiên bản của CMS, staging và site chính"] },
];
