# Khối trang công trình và News

Nguồn: `scripts/site/blocks.mjs`; CSS `.blk`, `.project-hero` (dùng chung `.hero` trong `detail.css`), `.blk-title`, `.blk-paragraph`, `.blk-image`, `.blk-image-text`, `.blk-pair`, `.blk-facts`, `.blk-quote`, `.blk-contact`, `.blk-cta`, `.blk-projects`, `.blk-news-cards`, `.blk-banners`; spec [layout-library R1](../../../docs/designs/site/layout-library.md#r1-danh-mục-khối), [projects R1, R3](../../../docs/designs/site/projects.md#r1-dải-công-trình-trên-trang-nhà-ở-và-kinh-doanh), [news R3](../../../docs/designs/site/news.md#r3-trang-bài).

Bộ khối dựng trang chi tiết công trình, bài News và dải công trình trên trang Nhà ở, Kinh doanh. Mỗi khối là một
`section.blk` cách nhau `section-gap`; dữ liệu khối nằm ở JSON, cùng dữ liệu ra cùng HTML. Preview dựng từ dữ liệu cố
định `scripts/docs/blocks-preview.json` theo thứ tự hero, tiêu đề, đoạn văn, ô thông số, ảnh cạnh chữ, cặp ảnh, ảnh lệch phải, trích
dẫn, liên hệ nhanh, dải công trình, CTA mũi tên, thẻ News liên quan. Gallery dùng khung [Gallery ngang](../Gallery/README.md).

| Khối | Cấu trúc | 1440 | 390 |
| --- | --- | --- | --- |
| Hero (`hero-project`) | Hero chung của trang tĩnh ([Hero](../Hero/README.md)): ảnh phủ kín nền tối, tên công trình chữ hoa trên tiêu đề, `tagline` 1 đến 3 dòng có một chữ nghiêng đậm 600 (rule chung phần nghiêng title hero), nút "Thiết kế không gian của bạn" tới khối Zalo, "Cuộn xuống"; trên điện thoại ảnh thu nhỏ, hoặc lia một trục `8%` chiều cao khung trong 6.6s khi CMS chọn lia (`data-hero-pan-dir`) | Cỡ tiêu đề chung các hero; tên 16px 600; nút 16px 600 cách tiêu đề 32px, gạch chân 3px khi rê chuột | Tên vẫn hiện, canh giữa; nút luôn gạch chân |
| Tiêu đề (`section-title`) | `h2` nét 400 | 64px/1.4 như Espacio | 40px/1.4 |
| Đoạn văn (`paragraph`) | Cột chữ ở nửa phải, thụt dòng đầu, dàn chữ theo Espacio | 24px/1.4 400, cột 600px, thụt 100px | 20.8px, cột 360px, thụt 50px |
| Ô thông số (`facts-grid`) | 2 tới 4 ô (trang công trình: Khu vực, Diện tích, Hạng mục, Vật liệu chính), mỗi ô nhô lên lần lượt khi vào viewport: nhãn chữ hoa trên, chữ dưới. Trang công trình như Espacio: tràn mép, ô ngăn bằng vạch dọc #d3d3d3, số 12.8px, nhãn thành tiêu đề lớn, chữ cỡ thân bài | 4 cột, gap 43.2px; nhãn 13px 600, chữ 19.44px. Trang công trình: 4 cột 360px, ô đệm 0 35px 90px, nhãn 28.8px 500, chữ 16px 400, cách nhau 15px | 2 cột 168px, gap 24px; chữ 18px. Trang công trình: một cột canh giữa, vạch ngang giữa các ô, ô đệm 45px 15px, nhãn 20.8px |
| Ảnh cạnh chữ (`media-text`) | Ảnh dọc cột trái, đoạn văn cột phải, như Espacio `-layout-parrafo -layout-right` | Lưới 1fr 2fr (445px, 890px), cách 35px, đoạn văn cách đỉnh 1em | Một cột: ảnh trên, chữ dưới |
| Ảnh (`media-single`) | Một ảnh: `wide`, `left-2-3`, `right-2-3`, `left-1-2`, `right-1-2` | `wide` rộng 1370px | Mọi vị trí rộng 360px |
| Cặp ảnh (`media-pair`) | Hai ảnh `equal`, `left-large`, `right-large` | Gap 40px; `left-large` 2:1. Trang công trình như Espacio: tràn mép, hai nửa bằng nhau gap 35px, ảnh nhỏ của `left-large`/`right-large` rộng 60% canh giữa | Một cột tràn mép 390px, gap 16px |
| Trích dẫn (`quote`) | `blockquote` cột phải, không thụt dòng, `cite` màu `muted` | Chữ 24px/1.4, cột tối đa 576px | 20.8px |
| Liên hệ nhanh (`contact-quick`) | Giữa bài: tiêu đề nét 400 trái, nút Zalo nền mực phải. Khối cuối trang: [mặt bằng](../Footer/README.md) | Tiêu đề 64px; nút 14px 600, cao 52px | Tiêu đề 40px, 32px khi hai chữ cuối dài hơn 15 ký tự ([hero-typography R7](../../../docs/designs/site/hero-typography.md#r7-không-chữ-mồ-côi-không-dấu-cuối-dòng-chốt)); nút xuống dưới |
| CTA mũi tên (`cta-arrow`) | Chữ hoa 15px 600 canh giữa, mũi tên 144 × 40px; trang News và công trình 16px 600, mũi tên 200 × 44px | Rê chuột: mũi tên trượt 0.75rem `0.4s` | Như PC; mũi tên trang News và công trình 150 × 33px |
| Dải công trình (`project-slider`) | Thẻ dọc so le cao thấp, dùng ở trang chủ, Residential, Commercial và trang công trình; tên chữ hoa dưới ảnh, track cuộn ngang snap; mọi dải đúng 5 thẻ như Espacio (owner 2026-12-19). Trên trang công trình có tiêu đề nghiêng canh giữa "Công trình khác" như Espacio "Other projects" | Mọi dải công trình (cả trang công trình), PC có chuột từ 1024px, một bố cục chung (owner 2026-12-15; `css-page-scoped-blocks.test.mjs` chặn selector `[data-barba-namespace]` mới trên `.blk-*`): thẻ 300 × 420px (tới 1200px 300 × 400px), gap 70px (50px), thẻ chẵn thấp 180px (120px), dải từ gutter tới mép phải cửa sổ, thẻ cuối bị cắt như Espacio (owner 2026-12-15); màn cảm ứng và tới 1023px mọi trang dùng chung token `--strip-card` 200px, `--strip-gap` 50px, `--strip-drop` 120px, ảnh cao 300px, chỉ thẻ trọn (owner 2026-12-14, 2026-12-19: cả trang công trình); tên cách ảnh 15px mọi trang; tiêu đề 64px nét 400 nghiêng | Điện thoại dọc và ngang: gap 15px, dải tới mép, hé thẻ kế; tiêu đề 40px |
| Tin khác (`news-cards`) | Tiêu đề căn giữa, 3 thẻ như dải News trang chủ ([NewsList](../NewsList/README.md)); không ghim `newsIds` thì build chọn cùng nhóm trước, rồi bài liên quan nhất ([news R3](../../../docs/designs/site/news.md#r3-trang-bài)) | Tiêu đề 64px; 3 cột 410px, gap 70px | Tiêu đề 40px; một cột, gap 30px |
| Banner (`banner-links`) | 1 tới 3 ảnh có tiêu đề, bấm sang trang khác | 1, 2 hoặc 3 cột | Một cột |

Khoảng cách giữa khối 90px trên PC, 30px trên phone; lề 35px PC, 15px phone. Hero công trình nền tối
(`data-header-tone="inverse"`); đầu bài News nền trắng (`ink`, owner 2026-11-11) và các khối còn lại nền giấy, header đậm. Ảnh hiện dần khi tải xong
([Motion](../../motion.md#ảnh-trong-card)); thứ tự khối trên phone giống PC.
