# Tạo media AI

Nguồn rule duy nhất cho mọi media tạo bằng AI trên site: công cụ, brief, chuỗi ảnh một không gian (công trình mẫu),
duyệt, phóng to. Hướng ảnh theo [Ảnh Advertising](advertising-images.md) và [Content và media](content.md); bối cảnh hợp
ngành của khách hàng theo [nghiên cứu khách hàng](../docs/reference/advertising-client-products.md). Agent tự kiểm ảnh
trước khi trình; không có agent chấm độc lập hay vòng chấm điểm, owner chỉ duyệt ảnh cuối (owner 2026-12-10, #1365).

## Công cụ

Owner chốt 2026-10-18. Công cụ đầu lỗi, hết lượt hoặc hết quota thì sang công cụ kế
tiếp đúng thứ tự; không bỏ bước. Trả phí chỉ bằng coin runninghub.ai, không dùng model
tính giá đô la (owner 2026-10-24).

| Việc | Thứ tự |
| --- | --- |
| Tạo ảnh | ChatGPT web, ChatGPT Codex hoặc CLI, runninghub.ai, kie.ai |
| Tạo video bằng model AI | kie.ai, runninghub.ai |
| Tạo nhạc | YuE2 trên runninghub.ai |
| AI agent biên tập video | [hyperframe.dev](http://hyperframe.dev/) |

- kie.ai chỉ dùng cho ảnh owner chỉ định; sửa chữ trên ảnh owner chỉ định bằng
  gpt-image-2.5 Sunburst trên kie.ai. API key theo [API key](../docs/operations/TOOLING.md#api-key).
- Owner cho phép thường trực (2026-11-14): mọi thread được tạo ảnh bằng Codex và ChatGPT web,
  kể cả tải ảnh tham khảo lên chatgpt.com, không cần owner gõ cho phép từng thread. Nhiều thread
  tạo song song, mỗi thread một tab Chrome riêng và chỉ đóng tab của mình.
- Codex: `codex exec -m gpt-6-sol -s workspace-write -C <dir> -i <ref>`, effort mặc định; giữ prompt dài, tạo mới
  thay vì sửa chồng; khi sửa ảnh dặn Codex không resize.

### gpt-image-2.5 trên kie.ai

Sunburst mặc định cho ảnh lên site (viết chữ đúng hơn Flare); Flare chỉ thử bố cục ảnh không chữ. Ảnh tham khảo qua
`input_urls`. Phân giải theo slot ([tải ảnh](../docs/designs/site/media-delivery.md)): 2K mặc định, 4K cho hero trang
chủ, 1K chỉ thử prompt.

## Media chung

Áp dụng cho ảnh, video và âm thanh (lời thoại, jingle) (owner chốt 2026-10-18):

- tên trên sản phẩm (biển, backdrop, bao bì, menu, bảng tên, cúp) không dùng danh
  từ riêng hay tên thương hiệu; dùng danh từ chung nói rõ tiệm làm gì ("Sửa xe",
  "Nước giải khát") kèm dòng phụ; owner chỉ định tên, slogan hay chữ thì dùng đúng
  nguyên văn; địa chỉ, đơn vị hành chính ghi bằng số (Khu phố 3, Ấp 2), không tên;
- từ xưng hô Nam Bộ (cô Ba, chú Tư, bà Năm) chỉ dùng ở bối cảnh bình dân, thân
  thuộc, gần gũi, hoặc niche sản phẩm cao cấp phong cách hoài cổ; không dùng ở văn
  phòng, hội nghị, showroom, tiệc cưới, nhà hàng;
- trong một bộ media (masonry, trang sản phẩm, chuỗi video) mỗi từ xưng hô xuất
  hiện tối đa một lần;
- chữ tiếng Việt phải là từ có thật, đúng từng chữ; tên món là món phổ biến ở địa
  phương (kẹo dừa, kẹo chuối), không chữ lỗi hay chữ vô nghĩa; kiểm ở bản phóng to,
  video kiểm mọi khung có chữ, âm thanh nghe lại toàn bộ lời;
- tay đỡ, thanh sắt bắt từ tường ra bảng vẫy hoặc từ trần xuống bảng treo: xem ảnh
  thực tế ở địa phương trước, làm chỉnh chu, hiện đại, gọn (thép hộp thẳng hàng,
  sơn cùng tông bảng, bản mã bắt bulông, tỷ lệ cân với bảng); không tạm bợ, cẩu thả;
- LED neon là dây neon silicone bản 6 đến 10 mm thi công được: nét liền, cong theo
  bán kính dây uốn được (không góc gắt, không nét mảnh kiểu neon thủy tinh), gài
  vào rãnh phay CNC trên mica nền hoặc máng nhôm, dây nguồn đi gọn. Dạng phổ biến
  trong decor: mica in UV hình màu, cắt CNC theo viền hình, LED neon chỉ nhấn nét
  chính. Áp cho mọi ảnh bảng hiệu LED; bảng có hình chi tiết (người, tô món, ly
  nước) làm dạng in UV, neon chỉ viền và nhấn nét;
- bảng tên, biển chức danh tối giản, không hoa văn rườm rà;
- hero Kinh doanh và nhà ở có nhiều nội thất, decor gia công CNC được; cabin,
  phòng nghỉ đặt ở vùng riêng tư, khuất lối đi chính; backdrop tiệc cưới là decor
  dựng, không in ấn.

## Tạo ảnh

1. **Tham khảo trước.** Mỗi brief có 2 đến 4 ảnh thực tế ở Việt Nam, tìm trên
   Pinterest trước, thiếu mới tìm Google Ảnh; lưu link nguồn. Chưa có tham khảo
   thì chưa tạo. Tham khảo chỉ để học loại sản phẩm, vật liệu, cấu tạo; không
   chép chữ, logo, người, watermark hay thiết kế y nguyên.
2. **Brief.** Agent viết brief từng ảnh rồi tạo, không qua agent phản biện brief
   (owner chốt 2026-10-14). Owner không duyệt brief, trừ sản phẩm chưa từng có
   ảnh trên site.
   ChatGPT tự thiết kế mọi media, agent khác chỉ nêu rule (owner chốt 2026-10-18): brief chỉ nêu các rule dưới đây và ý tưởng đại khái
   (loại sản phẩm, ngành, bối cảnh, cảm giác), không tả chi tiết hình khối, chữ hay
   bố cục. Model được tự sáng tạo trong khuôn khổ rule, đúng sản phẩm Trường Thịnh
   làm và dựng được thật (owner chốt 2026-10-17). Bối cảnh nằm trong vùng địa lý đã
   khảo sát ([SEO R2](../docs/designs/site/seo.md)). Không tên thương hiệu, logo hay nhãn hàng
   thật; tên, chữ, xưng hô và khung treo theo [Media chung](#media-chung).
   Brief nào cũng phải:
   - nêu cách che mặt của từng người bằng hình học khả thi với tư thế và góc
     máy (quay lưng, đi ra xa, nghiêng hoặc cúi, đầu khuất sau vật cao, vành nón,
     phụ kiện hoặc vật thể che, ngoài khung); mặt có thể thấy một phần nhưng
     không thấy rõ trọn vẹn; hiệu ứng ảnh nghệ thuật (ngược sáng, bóng che) được
     dùng để mặt không nhìn rõ; không kính hay mặt bóng hướng về máy; người buộc
     phải hướng về máy (người bán quay về phía khách) thì mặt không trực diện,
     chìm trong bóng che hoặc ngược sáng (owner chốt 2026-10-14, nới 2026-10-26);
   - xe bán hàng, quầy di động chụp từ hướng khách hàng, thấy trọn mặt trước xe;
     người bán đứng trong quầy, quay về phía khách (owner chốt 2026-10-14);
   - ngành kinh doanh khớp bối cảnh thật (không quầy khách sạn trong hội chợ);
   - đo vùng hiển thị thật của slot trong code khi ảnh bị cover crop hoặc có chữ
     đè, rồi ghi vị trí chủ thể theo vùng đó; chủ thể luôn giữa khung;
   - chữ trên biển, hộp đèn, decal là tên gọi hấp dẫn bằng từ ghép kèm một dòng
     phụ (slogan, motto), không ghi một từ trơn; thiết kế bắt mắt, đọc rõ từ xa
     theo tinh thần "để thương hiệu luôn trong tầm mắt" (không in câu này); chữ
     đủ lớn để đọc đúng dấu; biển một mặt quay về máy; chữ LED ma trận không đặt
     ở cỡ nhỏ (owner chốt 2026-10-14); chữ lớn, nét dày, ưu tiên hình;
     chữ AI lỗi thì đổi font hoặc góc nhìn (2026-10-26); dòng phụ là slogan,
     motto, không phải địa danh (owner 2026-10-14);
   - không dùng xe đẩy inox kiểu cũ có tủ kính ba mặt (như xe hủ tiếu), owner
     loại 2026-10-14;
   - graphic trên sản phẩm (decal, mặt in, mặt hộp đèn) cũng theo tinh thần trên:
     nhận diện đậm, đơn giản, nhận ra từ xa; hạn chế ảnh sản phẩm đặt tại xưởng,
     ưu tiên nơi dùng thật (owner chốt 2026-10-14);
   - chỉ tả sản phẩm Trường Thịnh làm: có làm màn hình LED ghép module cho sân khấu
     và hội trường (backdrop sân khấu có khung trang trí, màn hội trường, phòng họp);
     ảnh phải thấy rõ màn ghép module (đường ghép đều, cabinet, khung đỡ hoặc treo
     chắc, mới, sạch) để không giống màn máy chiếu (owner chốt 2026-10-17, thay chốt
     2026-10-14). Chỉ làm màn LED ghép module lắp cố định cho sân khấu và hội trường;
     màn LED cho thuê sự kiện (dựng tạm, truss cho thuê) và màn LED ngoài trời gắn
     tường nhà không làm, ảnh các loại đó là sai nhóm (owner chốt 2026-10-17); hộp
     đèn sáng đều, trông mới, không loang lổ;
   - bối cảnh tài chính, ngân hàng chỉ dùng cho nhóm sản phẩm văn phòng, cảnh
     trong văn phòng hoặc mặt tiền tòa nhà (owner chốt 2026-10-14);
   - ảnh có thể thuộc nhiều phân loại (vừa bảng hiệu vừa LED decor): mọi sản phẩm
     Trường Thịnh làm hiện trong ảnh đều chỉnh chu, độc đáo, đúng tinh thần slogan;
     giá treo, tay đỡ, khung trông mới (owner chốt 2026-10-14);
   - không lặp cảnh, chữ của ảnh owner đã giữ trong cùng nhóm.
   - không gian chỉnh chu, sạch sẽ, tử tế: tường sơn phẳng, sàn khô sạch, đồ xếp
     gọn; không bẩn, ố, rêu, bong tróc, rác, vũng nước. Độ thật lấy từ ánh sáng và
     nhiễu ảnh, không từ vết bẩn (owner chốt 2026-10-14). Quán xưa cũ có gu là
     niche được giữ: không gian làm nền, sản phẩm nổi bật và hợp chất liệu với
     không gian (hộp đèn khung gỗ trong quán cổ).
   - ảnh như chụp bằng máy ảnh thật: ánh sáng tự nhiên, nhiễu cảm biến, độ sâu
     trường ảnh; không bề mặt mịn bóng kiểu dựng 3D (owner chốt 2026-10-13);
   - nội thất đúng công năng: lối đi, chân cầu thang thông thoáng; sofa quay vào
     phòng, không chắn lối; không tủ cao sát bếp (owner chốt 2026-10-17).
   - kiến trúc có thật ngoài đời, không kiến trúc giả tưởng; tỷ lệ trụ và bảng như
     công trình thật; đường chân trời phía sau liền mạch; không cảnh trao tay ở nhà
     thuốc, y tế (owner 2026-10-14).
   - mặt xe bán hàng, standee: owner thích in ảnh tràn mặt (sản phẩm thật ở nửa dưới,
     lá nhiệt đới ở góc, tên và slogan trên cùng); không mảng phẳng hai màu một icon.
     Thiết kế lại thì nêu mục tiêu và ràng buộc, để model tự thiết kế, giữ ảnh nền đã
     chọn làm tham khảo.
   - ảnh News không dùng lại ảnh có trên site; ảnh công trình chỉ ở trang công trình đó.
3. **Tạo.** Công cụ theo thứ tự fallback ở [Công cụ](#công-cụ)
   (ChatGPT web trước; owner chốt 2026-10-18, thay chốt "chỉ Codex, không RunningHub"
   2026-10-15). Mỗi yêu cầu hoặc brief chỉ 1 ảnh; owner yêu cầu thì mới tạo thêm
   (owner chốt 2026-10-13). `record.json` ghi công cụ và model đọc từ C2PA của ảnh
   ("ChatGPT gpt-image"); phiên Codex chạy gpt-6-sol (owner chốt 2026-10-17). Không
   tự đổi model trong một công cụ. Không bao giờ dùng
   model astra ở bất kỳ bước dựng ảnh nào (owner chốt 2026-10-14).
   Prompt viết theo những gì model làm theo được:
   - ràng buộc chính của chủ thể đặt ở đầu prompt, viết dạng khẳng định có vị trí
     cụ thể ("bình gas ở đầu TRÁI xe"), vì câu cấm hay bị bỏ qua;
   - bố cục tả bằng lời (cảnh toàn, trung, cận; trái, giữa, phải; góc máy), không
     dùng phần trăm khung hình;
   - bối cảnh tỉnh lẻ miền Tây ghi rõ nhà thấp tầng, không tòa tháp, không resort;
   - chữ chủ thể gồm tên và một dòng phụ, prompt đánh vần từng dấu; biển nền
     không có chữ đọc được;
   - tư thế người không mâu thuẫn với cách che mặt (nhân viên trao ly thì khách
     buộc phải quay về máy);
   - ảnh tham khảo chỉ để học hình dạng, vật liệu, cấu tạo, tỷ lệ thật; không học
     bố cục, người, chữ, thương hiệu;
   - không dùng từ headline, title, caption trong prompt vì model in chữ vào ảnh;
     ảnh không chữ ghi rõ không có chữ ở bất kỳ đâu (owner chốt 2026-10-17);
   - chuỗi ảnh một không gian theo [Chuỗi ảnh một không gian](#chuỗi-ảnh-một-không-gian);
   - sửa ảnh owner đã chọn bằng chế độ image edit trên chính ảnh đó, liệt kê phần
     giữ nguyên và phần sửa (owner chốt 2026-10-17); ảnh đã sửa hai lần mà còn
     lỗi thì tạo mới từ đầu, vì sửa chồng làm ảnh xuống cấp (owner chốt 2026-10-18);
   - thiết bị mặt trơn không logo; hút mùi rộng bằng bếp và đúng tâm bếp;
   - ảnh hero trang chủ: chữ hero canh giữa khung (`src/site/style.css`
     `.hero-content` top 50%), nên dải giữa khung để trơn, chủ thể ở phần ba dưới
     để cắt dọc điện thoại vẫn thấy; decor nhẹ tông trầm, tương phản thấp được phép
     cả phía sau chữ, nhưng vật sáng (hộp đèn, mặt đá sáng, đèn, mảng trắng) không
     được nằm sau chữ; không gian phải có tỷ lệ công trình thật (thấy trần, chiều
     cao tường và kích thước đồ hợp lý), không tạo khoảng tường tối cao vô tận chỉ
     để có chỗ đặt chữ; sản phẩm quảng cáo trong hero chỉ có icon và mảng màu,
     không chữ, vì chữ hero đè lên (owner chốt 2026-10-17);
   - prompt đúng của từng ảnh lưu `p-<id>.txt`;
   - chữ trong ảnh kiểm từng ký tự có dấu ở bản phóng to (dễ sai: Ờ, Ừ, Ữ, Ỡ); sai
     một dấu là chữ chủ thể sai.
4. **Hồ sơ.** Mỗi đợt một thư mục `source-assets/<đợt>/` trên PC: prompt
   `p-<id>.txt`, ảnh gốc, `record.json` (file, SHA-256, kích thước, provenance
   kèm model đọc từ C2PA, thiếu thì `unknown`), `ref/` gồm ảnh tham khảo và
   `sources.json`.
5. **Owner duyệt cuối** trên trang duyệt (artifact claude.ai, không đưa đường dẫn PC):
   ảnh cũ cạnh ảnh mới, kèm link tham khảo, link chat ChatGPT, zoom toàn màn hình
   100%, công cụ khoanh vùng (mask) để sửa, ô ghi chú gen lại; không hiện logo SVG.
   Chỉ ảnh owner lấy mới vào PR; ảnh không đạt thì gen lại, owner quyết ảnh gen lại có
   quay lại trang duyệt không.

## Tự kiểm trước khi trình owner

Ảnh có một trong các lỗi sau thì không trình, tạo lại: thấy rõ trọn mặt (che một phần thì được); thương hiệu hoặc watermark sao
chép; chép chữ, logo hoặc thiết kế của ảnh tham khảo; chữ chủ thể sai; kết cấu
bất khả thi hoặc xưởng không làm được; sai nhóm; sản phẩm lớn bị cắt; crop
hoặc kéo méo để ép tỷ lệ; khai sai provenance; bản crop hoặc export lại coi
như ảnh mới; ảnh trong chuỗi không định vị được trên mặt bằng hoặc mâu thuẫn ảnh
khác của chuỗi; chủ thể hoặc chi tiết sáng nằm trong vùng chữ của slot.

Ảnh sửa thì `record.json` ghi đúng SHA-256 mới. Owner phát hiện lỗi thì lần duyệt cũ mất hiệu lực.

## Chuỗi ảnh một không gian

Cho chuỗi ảnh của một không gian (công trình mẫu trang Công trình, series nhà ở, kinh doanh); mâu thuẫn với
[Tạo ảnh](#tạo-ảnh) thì mục này thắng.

### Bản vẽ trước, ảnh sau

- Mỗi lần gen hoặc gen lại, owner duyệt bản vẽ hiện hành trước: mặt bằng, góc máy,
  bảng thống kê món. Bản vẽ cũ sai chuẩn gỡ khỏi trang duyệt (owner 2026-11-11).
- Họa tiết, chi tiết trang trí (chạm, ghép veneer, tranh gạch, vòm) có bản vẽ chi tiết
  ghi kích thước; prompt của ảnh có chi tiết đó kèm bản vẽ tương ứng (owner 2026-11-11).
- Mặt bằng gửi model chỉ là PNG có mã F/D/W và vị trí, hướng, số camera; mỗi bảng (món,
  vật liệu, góc máy, đèn, decor tường) là một CSV riêng (owner 2026-11-11, 2026-11-12).
- Ảnh ghi rõ camera: tên file `cam-04.png`, hồ sơ và trang duyệt ghi "Camera 4"; không in
  chữ lên ảnh (owner 2026-11-12). Render 3D clay chỉ là gợi ý lỏng (owner 2026-11-11).
- Đổi thiết kế, bỏ hay dời camera: sửa dữ liệu, CSV, mặt bằng trước, ghi changelog, rồi
  mới gen; số các camera khác giữ nguyên (owner 2026-11-13).

### Ảnh ref và moodboard

1. Brief mỗi công trình (`moodboard/brief.md`): phong cách, bảng màu, vật liệu, đồ chính,
   đèn, decor, lấy từ CSV món và vật liệu.
2. Tìm ảnh ref trên web theo nhóm món (đầu giường, kệ TV, tủ bếp, decor). Lưu ảnh cạnh
   `refs.csv` (file, URL ảnh, trang nguồn, ảnh cho thấy gì, dùng cho món nào). Ref chỉ để
   học kiểu món, không chép màu, thiết kế, không đưa lên site.
3. Moodboard tạo bằng ChatGPT web từ brief kèm ref, đủ chuẩn đưa lên site; lưu
   `moodboard-01.png`, `chat.md`, `record.json`; owner duyệt trước khi gen ảnh camera
   (owner 2026-11-13). Không dùng Pinterest API làm moodboard.
4. Gen từng camera kèm moodboard (chỉ để theo màu, vật liệu, decor; không chép bố cục)
   và chỉ những ref hợp góc đó (ví dụ ref cửa sổ bếp cho camera thấy bếp).

### Nhất quán giữa các góc

- Vẽ mặt bằng bố trí camera là lúc định trước vai trò từng camera (owner 2026-11-14):
  camera tổng (ảnh rất rộng thấy đủ món chung của khu), camera chuẩn (neo) cho từng khu,
  và mỗi camera còn lại theo neo nào. CSV góc máy có cột `vai_tro` (`tong`, `neo`, `theo`)
  và `neo` (số camera neo); owner duyệt cùng bản vẽ. Camera tổng thường là neo luôn.
- Góc khác theo ảnh neo; CSV lệch ảnh neo thì ảnh neo thắng. Owner đổi neo (ví dụ chỉ
  định camera 1 cho bếp ăn) thì sửa CSV trước khi gen tiếp.
- Gen lần lượt, ảnh tổng và ảnh neo trước; ảnh sau sửa từ ảnh tổng hoặc kèm ảnh neo,
  ghi neo là camera nào; prompt nêu ảnh mới thấy gì (trái, giữa, phải), hướng nhìn theo mặt bằng (owner 2026-11-09).
- Món chung có mô tả chữ và ảnh cắt từ ảnh chuẩn (`mon-chung.json`), chép vào prompt mọi
  góc thấy món đó; mảng tường, khu vực không có mã món cũng có ảnh cắt riêng.
- Góc mới khó đặt: vẽ đỏ lên bản sao ảnh chuẩn vị trí camera mới, mũi tên hướng nhìn,
  hai mép vùng nhìn; gửi kèm mô tả, ảnh chuẩn nguyên bản, mặt bằng; prompt ghi nét đỏ
  chỉ để hướng dẫn, không vẽ ra ảnh (owner 2026-11-13).
- Món chung (cửa, cửa sổ, đồ, vật liệu, đồ trên mặt bếp, mặt bàn) giống hệt mọi góc; ảnh
  lệch là ảnh sai (owner 2026-11-11). Trước khi đưa owner, dựng trang so sánh
  `so-sanh-*.png`: cắt cùng món từ ảnh chuẩn và từng ảnh đặt cạnh nhau; khác bất kỳ chỗ
  nào thì sửa một lượt rồi báo đạt hay không theo từng camera.
- Lệch ít (một món, một mảng tường): sửa trên chính ảnh, giữ khung; lệch nhiều hoặc góc
  thấy phần khó thống nhất: gen mới, hoặc đổi góc cho phần đó ra khỏi khung, hoặc owner
  bỏ camera (owner 2026-11-13).
- Codex chạy từng ảnh một; ảnh cũ đổi tên đuôi `-<vòng>-truoc`, không xóa; mỗi ảnh một
  `record.json`.

### Thiết kế

- Nội thất nổi bật, có điểm nhấn; hạn chế mây tre, lam gỗ (owner 2026-11-11).
- Mái ngói thì trong nhà có trần phẳng; hiên không cần (owner 2026-11-11).
- Có bản vẽ đèn trần, đèn tường, decor tường; tường không trống (owner 2026-11-13).
- Bếp có tủ treo, hút mùi nằm trong tủ; khung tủ thẳng, cánh có thể cong (owner 2026-11-13).

### Người và xe

Áp cho mọi công trình mẫu; thắng cách che mặt ở [Tạo ảnh](#tạo-ảnh) (owner 2026-11-14).

- Ảnh thấy đường phố: xe máy đậu trên vỉa hè, có thể có ô tô đậu dưới đường; không xe đang chạy, không người ngoài đường.
- Trong cửa hàng: vài người, có nhân viên, tư thế tự nhiên, không nhìn vào máy (đọc sách, lướt điện thoại). Thấy mặt
  được nhưng hạn chế thấy trọn khuôn mặt.

## Phóng to

- Ảnh owner duyệt lên site ngay bằng bản 1k AI gen, không giữ lại chờ phóng to; PNG 1k lưu ở
  `source-assets\topaz-goc-1k-20261110\_cho-len-site` kèm dòng `danh-sach.csv`, owner phóng to sau
  (owner 2026-11-16).
- PNG gốc: mọi ảnh AI gen được duyệt đều giữ đúng file PNG do AI xuất ra (owner 2026-11-17).
  Mỗi ảnh master trong `src/site/assets/content` có một dòng ở [png-goc.csv](../docs/operations/png-goc.csv)
  (`anh,png,sha256`, đường dẫn PNG tính từ `E:\TruongThinh-Website`). `pnpm qa:docs` báo đỏ khi
  ảnh trên site không có dòng, hoặc PR thêm ảnh mới mà dòng thiếu PNG và sha256; ảnh không phải
  AI gen ghi `PNG gốc: không có - <lý do>` trong PR. Dòng cũ để trống PNG là ảnh audit chưa tìm ra.
- Owner tự phóng to ảnh gốc của site bằng Topaz Gigapixel (2026-11-12). Agent phóng to
  bằng workflow B (SeedVR2 chia khối, làm nét) trên runninghub.ai, 12 đến 15 coin mỗi ảnh
  (owner chọn 2026-10-24, xác nhận 2026-10-25).
- Đã loại: Real-ESRGAN, upscale 4K của kie.ai, SeedVR2 7B, Qwen-Image, VOSR2. Biển có chữ không dùng model phục hồi
  sinh chữ.
- Chọn ảnh theo file site build thật tham chiếu (`.site-output` từ
  `scripts/site/prepare-static-assets.mjs`), không theo file trong thư mục assets.
- Dữ liệu card và media: [card nhiều media](../docs/designs/site/media-card.md).
- Xóa metadata ảnh từ runninghub.ai (có thể chứa token owner), rồi ghi SHA-256 mới.
- Ảnh phóng to đã duyệt giữ làm bản gốc ở `source-assets\upscale-da-duyet` trên ổ E và
  chép sang ổ D; ảnh gốc từng card ở `source-assets\anh-goc-theo-the`, tên `<số card>-<tên>`.
  Owner có thể sửa tay ảnh gốc ở đó và yêu cầu cập nhật mọi chỗ liên quan.

## Chú thích thuật ngữ

- **Provenance**: nguồn gốc có thể truy nguyên của ảnh (model, SHA-256, tham khảo).
- **C2PA**: metadata nhúng trong ảnh cho biết công cụ và model đã tạo ảnh.
- **Công trình mẫu**: công trình dựng bằng ảnh AI để minh họa năng lực trên trang Công trình.
- **Neo**: ảnh camera đã duyệt gửi kèm prompt để model giữ đúng món chung; **camera tổng** là góc rất rộng gen đầu tiên.
- **Moodboard**: tấm ghép ảnh định hướng màu, vật liệu, đồ và decor của một công trình.
- **Upscale**: phóng to ảnh lên độ phân giải cao hơn.
