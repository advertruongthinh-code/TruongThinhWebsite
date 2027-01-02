# Khối trang con

Nguồn: CSS `.detail-lead`, `.detail-heading`, `.detail-note`; spec [ba trang con R2, R8](../../../docs/designs/site/detail-pages.md#r2-residential-và-commercial-section-và-nội-dung).

Lead và Heading dựng nhịp chữ trên Residential, Commercial, About; Note là đoạn chữ sau ảnh hoặc sau Heading, có trên About. Preview lấy từ Residential theo thứ tự lead, heading.

| Khối | Cấu trúc | 1440 | 390 |
| --- | --- | --- | --- |
| Lead | Tiêu đề `gallery-title` nét 400 phần cuối nghiêng, đoạn dẫn lệch phải | Tiêu đề 64px; đoạn 24px/33.6 rộng 600px, thụt 100px | 40px; đoạn 20.8px, thụt 50px |
| Heading | Eyebrow `label` 12.8px 600 chữ hoa, tiêu đề `section-heading` | Tiêu đề 64px 400, 1.4 | 40px |
| Note | Một đoạn, lệch phải, thụt dòng đầu | 24px/33.6 400 rộng 600px, thụt 100px | 20.8px, thụt 50px |

Ảnh hiện dần `0.45s` khi tải xong
([Motion](../../motion.md#ảnh-trong-card)); tiêu đề reveal theo dòng ([Motion](../../motion.md#text)).
