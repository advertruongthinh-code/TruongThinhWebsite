# Dòng thời gian About

Nguồn: CSS `.about-journey`; trạng thái mốc `detail.js` (`mountAboutJourney`); spec [ba trang con R9](../../../docs/designs/site/detail-pages.md#r9-about-dòng-thời-gian-chín-bản-vẽ).

Chín mốc của Trường Thịnh (Những năm 2000 tới Hôm nay, có 2021 máy dán cạnh), mỗi mốc một bản vẽ nét. Preview là các bản vẽ đã vẽ xong.

## Bản vẽ

- Nét isometric hoặc chiếu xiên, một độ dày nét, màu theo bảng `--art-line`, `--art-face`, `--art-side`, `--art-accent` của từng
  bản vẽ; khối nổi có nét gấp ở mọi góc sắc, không bo góc chỗ cần nét gấp.
- Mặt cong có màu (khối trụ, góc bo, nắp máy in, đũa) tô chuyển sáng tối kiểu falloff, không kẻ nét chỗ cong. Không nét nào lố
  khỏi vùng của nó (rãnh cánh tủ Hôm nay chạm biên tủ theo đường bo, không lố ra ngoài); vật trước che vật sau đúng thứ tự. Máy in, CNC, máy dán cạnh có chi tiết như ảnh mẫu
  của owner nhưng giữ nét và bảng màu này: bảng điều khiển máy in chỉ có nút (nút bốn hướng và hai nút tròn), không màn hình, dây mực giấu dưới nắp che; đầu CNC là khối hộp, khối trụ và một nét đậm. Ba máy đủ chi tiết như
  file vector owner gửi 2026-11-28, mọi khối dựng từ toạ độ ba trục nên cạnh cùng trục song song và che khuất đúng; nét nhỏ cùng loại gộp một
  `path`; đinh xích và con lăn dùng màu mực của bản vẽ. Không
  ghi mã máy hay khổ ván lên hình.
- Mỗi mốc vẽ máy hoặc sản phẩm, không cả hai; không biểu tượng tôn giáo. Mốc 2020 là tấm ván nesting phôi tủ (bản vẽ kỹ thuật, không
  vân gỗ, không ghi khổ ván).
- Sinh bằng `draw6.py` (Library `thiet-ke-trang-gioi-thieu/v2/`; tấm ván: `nesting/build_svg.py`), không sửa tay.

## Bố cục

- Từ 981px: mỗi mốc có bản vẽ đủ của nó ở cột trái, ngang năm; khi chữ vừa khung thì danh sách ghim và các mốc thay nhau tại chỗ (owner 2026-12-13), không thì hình trôi cùng chữ; cột phải chín `article` mốc, năm và mô tả hiện dần theo cuộn. Thanh tiến độ nằm
  ở khe giữa hai cột, chạy từ nút đầu qua Hôm nay rồi mờ dần (tương lai); mỗi nút ngang tâm năm của mốc mình và trôi cùng chữ; phần cam bám vạch 55% chiều cao màn hình và dừng ở nút cuối.
- Tới 980px: một cột, mỗi mốc có bản vẽ đủ của nó ở trên chữ, không thanh tiến độ. Sân khấu vẫn render trong ô 1px trong suốt
  (không `display: none`), vì ảnh nhỏ dùng lại bản vẽ của nó.

## Chuyển động

- Mỗi hình có ba màu mực trên giấy trắng. Đen giữ nét và bóng nhẹ, hai màu nhấn đặt ở chi tiết chính. Các mốc đầu, 2005 và 2012 dùng cyan và magenta, mốc 2006 dùng magenta và vàng, các mốc còn lại dùng cyan và vàng. Nét viền luôn nằm trên mảng halftone của từng hình khối. C, M, Y, K lần lượt là xanh cyan, hồng magenta, vàng và đen, dùng sắc độ phù hợp trên màn hình (vàng đậm ánh hổ phách) qua bốn biến `--print-*` trong `detail.css`. Ở mốc 2015, tấm vật liệu đang cắt dùng halftone vàng, đường cắt và cụm đầu CNC dùng mực K, tủ điều khiển màu cyan. Màn hình tủ điều khiển CNC và hộp điều khiển máy dán cạnh để giấy kèm hạt, không tô đen, không vệt phản chiếu; giao diện vẽ bằng ô vuông và nét mảnh: CNC theo bố cục NCstudio giản lược (thanh menu, khung đường chạy dao có chữ T, ba ô số đọc), máy dán cạnh theo màn hình công đoạn giản lược (dòng tiêu đề, bốn ô công đoạn, hai phím rộng); lề quanh giao diện đều nhau; khe thoát nhiệt trên đầu CNC là vạch dày. Mép bo đứng giữa mặt trước và mặt hông của hai hộc máy in chuyển sáng tối qua nhiều bậc hạt. Ở mốc 2021, băng con lăn và khay trái chỉ dùng mực đen. Hộp điều khiển và trụ đỡ dùng cyan, tấm ở giữa và sọc trên thân máy dùng vàng đậm. Hạt tròn và hạt bầu dục xoay theo màu mực. “Hôm nay” giữ bàn, gương vòm, sách và bình cành, gương không có hình. Một đường nét đứt chia xéo hình (owner 2026-12-13): nửa trên trái là bản phác nét liền, các mảng để giấy trắng chưa in hạt, có tấm thẻ phẳng quay về người xem với một sao bốn cánh vàng lớn và hai sao cyan nhỏ; nửa dưới phải in đủ halftone. Mỗi đầu tủ bo có mười rãnh dọc cách đều từ mép bo tới nét cánh. Hai chân tủ bo vào trong, nối liền thanh đáy. Trang tải trước WebP 2× trong phạm vi hai màn hình cho tám hình, giữ SVG dự phòng và dùng SVG trực tiếp cho tấm ván 2020 dựng đứng, rộng bằng nửa chiều cao, căn giữa trong cột ảnh. Khung ván cao tối đa 80vh (44rem) trên máy tính và 74vh (36rem) trên điện thoại. Từ 981px, hai cột rộng bằng nhau, tâm đường tiến độ và các nút trùng với trục giữa màn hình. Sau khi đổi nét, chấm hoặc màu, chạy `node scripts/site/render-journey-prints.mjs`. Lớp phủ ảnh đầu trang được tách riêng khi cuộn. Mặt nạ tạm giới hạn cạnh dài 768 px. Khi đỉnh hình đi từ 96% đến 32% chiều cao màn hình, 59% đầu hành trình vẽ nét, 32% tiếp in từng khối màu, 9% cuối làm tan mặt nạ. Đường cam bám vạch 55% màn hình. Chữ đi lên 60px và hiện dần như News trang chủ, năm trước rồi đến mô tả, lệch 100ms trên nhịp 700ms quy đổi theo vị trí cuộn. Cuộn ngược thì tua ngược. Từ 981px, khi chữ của mọi mốc vừa khung, danh sách ghim lại và cuộn chỉ đổi mốc, trang không trôi (owner 2026-12-13: cuộn mà không có cảm giác cuộn, hình và chữ hiện khi cuộn). Section thành đường cuộn, mỗi mốc một bước 80% chiều cao màn hình; mốc gần nhất được hiện. Đổi mốc chạy theo nhịp của site, không theo vị trí cuộn (owner 2026-12-13: cân nhịp theo design system, dùng lại motion chữ): mốc cũ mờ và nhích lên 20px trong `--dur-base`, rồi năm và mô tả nhô lên 60px, mờ sang rõ trong `--dur-hover` `--ease`, mô tả trễ 0,1s, như lượt đổi bài của News trang chủ; hình in theo nhịp line reveal (1,9s power4.out, sau `--dur-base`); vạch cam chạy tới dấu mốc trong `--dur-card` `--ease`. Mốc đã rời được đặt lại, quay về thì chạy lại. Mỗi lần lăn chuột hoặc vuốt đi đúng một mốc, dù cuộn dài bao nhiêu (owner 2026-12-13): sự kiện đầu của cử chỉ trượt `--dur-card` (400ms) với `--ease` tới điểm mốc kế tiếp; các sự kiện sau của cùng cử chỉ (quán tính) bị nuốt tới khi ngừng 140ms, nhưng sau khi trượt xong, nấc cuộn mạnh lên lại (quán tính chỉ giảm dần) tính là cử chỉ mới. Mọi mốc chiếm trọn khung nên tiêu đề năm luôn ở cùng một chỗ; tiêu đề và mô tả đi lên như danh sách cuộn thường (owner 2026-12-13 bỏ hiệu ứng tiêu đề riêng). Phím Page Up, Page Down cũng đi đúng một mốc (owner 2026-12-13), trừ khi con trỏ đang trong ô nhập hoặc menu đang mở. Ở mốc đầu cuộn lên, ở mốc cuối cuộn xuống thì trang cuộn tiếp. Đường tiến độ ghi chín mốc cách đều (nhãn là tiêu đề mốc, bên trái dấu vuông), bấm vào thì trượt tới mốc đó; mốc hiện tại tô cam, mốc đã qua viền cam, nút mốc trong từng `article` ẩn. Hình cao tối đa bằng khung. Màn hẹp, giảm chuyển động hoặc chữ không vừa khung thì danh sách cuộn thường, không bắt cử chỉ. Khi giảm chuyển động hoặc tắt JavaScript, hình hiện đủ ngay.
- Màu chỉ đến từ hạt halftone, hạt mang màu của vùng; không nền màu đặc. Mọi hình dùng cùng cỡ hạt: ô lưới 3.8, bán kính hạt không quá khoảng 1.05 cho cả mực K lẫn màu nhấn (tấm ván 2020 vẽ to gấp 2.52 lần nên số đo nhân tương ứng). Một nguồn sáng trên trái: mặt trên sáng, mặt trước vừa, mặt hông tối.

## Chú thích thuật ngữ

- **Nesting**: xếp phôi trên tấm ván để cắt CNC tốn ít ván nhất.
- **Nét gấp**: đường nối góc mặt trước với góc mặt sau, cho thấy khối nổi.
