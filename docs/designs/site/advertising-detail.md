---
title: Detail Advertising
status: live
source:
  - src/site/masonry/ask-price.mjs
  - src/site/masonry/suggestion-slideshow.mjs
  - src/site/masonry/push-rotator.mjs
tests:
  - tests/site/advertising-photo-layout.test.mjs
  - tests/site/advertising-products-history.test.mjs
  - tests/site/soft/advertising-full-span-p72.e2e.mjs
  - tests/site/advertising-primary-p14.e2e.mjs
  - tests/site/advertising-detail-breadcrumb.e2e.mjs
  - tests/site/advertising-single-related.e2e.mjs
  - tests/site/advertising-suggestion-conditional.e2e.mjs
  - tests/site/advertising-suggestion-info.e2e.mjs
  - tests/site/advertising-suggestion-layout.e2e.mjs
  - tests/site/soft/advertising-suggestion-motion.e2e.mjs
  - tests/site/advertising-return-p74.e2e.mjs
  - tests/site/related-scroll-device.mjs
  - tests/site/soft/advertising-primary-edge.e2e.mjs
updated: 2027-01-02
---

# Detail Advertising

## Mục đích

Trang card `/<locale>/advertising-products/p/<id>/` ([SEO media R1](media-seo.md)) mở detail tại chỗ: primary (ảnh, nhóm,
mô tả, CTA), suggestion, related và viewer phóng to. Spec này sở hữu detail và history giữa masonry với detail. Masonry,
card, seed ở [masonry](advertising-masonry.md); skeleton chờ ảnh ở [loading glass](loading-glass-and-page-entry.md); Kính ở
[Kính](glass-surface.md); zoom chạm ở [viewer chạm](advertising-viewer-touch-zoom.md); header, menu, veil ở [shell](site-shell.md).

## Hành vi

### R1. URL và vào detail

URL detail là path `p/<id>` (id ổn định của card), tùy chọn `?tag=<tag-id>`; nhóm luôn là nhóm của ảnh
(`parseBrowseLocation`). `?photo=<id>` cũ vẫn mở và đổi sang path; id lạ thì về masonry; `tag` lạ thì bỏ;
khi mount, runtime ghi URL chuẩn bằng `replaceState`. Bấm card masonry ([masonry R8](advertising-masonry.md#r8-card-và-ảnh-trong-card))
hoặc card related gọi `openPhoto`: lưu entry hiện tại (masonry: nhóm, card, scroll) rồi push entry detail mới ở Y=0;
primary mở media đang active trên card. Bấm lại ảnh đang xem không làm gì. Tải thẳng hoặc F5 URL detail mở media cover.
Body có `is-detail`: masonry, hero, project index, quy trình ẩn (CTA masonry chuyển xuống cuối related, [CTA R9](advertising-cta-center-parallax.md#r9-cta-cuối-related-ở-detail)); gạch chân mục Advertising trên
navbar ẩn trừ khi hover, focus. Không clone ảnh, veil hay khóa cuộn ([loading glass R4](loading-glass-and-page-entry.md#r4-mở-ảnh-tại-chỗ)).

```gherkin
Given masonry /advertising-products/ đang ở Y0
When bấm card kiosk-posm-07
Then URL là /advertising-products/p/kiosk-posm-07/, history thêm đúng một entry, detail ở Y=0
And không có clone ảnh giữa card và primary
```

### R2. Hình học primary

`computeDetailGeometry` (`masonry/layout.mjs`): primary rộng `min(3, N)` cột với `N` cột masonry (2 đến 4); số cột
không đổi theo chiều xoay. `split` khi `N = 4` hoặc viewport ngang (rộng hơn cao): vùng ảnh `span - 1` cột cao `min(W/r, H)`
([player R6](primary-video-player.md#r6-khung-primary-cao-theo-media-ngang)), info một cột cao bằng vùng ảnh; `H` là viewport dưới header
thu gọn (R10) trừ safe area; `split` trừ thêm gap và `50px` để related lộ dưới (owner 2026-11-07). `N <= 3` và viewport dọc là `pinterest` (`detailLayoutMode`, runtime dùng cùng hàm): ảnh trên, info dưới, theo ba quy tắc (owner 2026-12-24):

- **Lề dưới:** primary cao tới đáy màn hình trừ một lề, bằng lề trái, phải và trên của nó (`15px` khi màn rộng tới 750px, `25px` tới 1200px, `35px` khi rộng hơn). Mô tả ngắn thì primary co theo chữ.
- **Ảnh:** khung rộng hết primary, ảnh rộng đầy khung khi chỗ còn lại vẫn đủ cho mức tối thiểu của info (nhóm, thumbnail, ba dòng mô tả, CTA). Ảnh cao hơn mức đó thì thu nhỏ, và dải zoom blur mỗi bên rộng ít nhất `10%` khung, không bao giờ là một vệt mảnh.
- **Mô tả:** nhận phần ảnh để lại; dài hơn thì theo quy tắc cảm ứng, chuột ở dưới.

Màn thấp tới mức ảnh còn dưới `20%` chiều cao thì ảnh lấy luôn phần lề dưới.

Mô tả dài hơn chỗ của nó (owner 2026-12-24):

- **Cảm ứng** (`TruongThinhEnv.phone`, cả dọc và ngang): mô tả hiện đủ trong trang, primary cao thêm theo chữ, không có khung cuộn riêng (`fullDescription`); card nhiều media lấy chiều cao của mô tả dài nhất nên đổi media thì primary và related đứng yên. CTA ghim cách đáy màn hình một lề khi chữ còn chạy bên dưới, đọc hết thì đứng ngay dưới dòng cuối.
- **Chuột:** mô tả cuộn trong khung như R3, CTA nằm trong primary.

`split` có cột chữ cao hơn media thì related bắt đầu ngay dưới media ở các cột của media (`primaryBottomAt`), không để ô trống.

Ảnh `contain` trong vùng;
dư quá `0.5px` thì `data-detail-glass="true"`, nền là bản sao cover của ảnh dưới Kính. Không đủ ba dòng mô tả (hoặc cả mô tả nếu ngắn hơn) cùng nhóm, thumbnail, CTA thì primary cao thêm tối thiểu (`measureInfo`); người xem cuộn để đọc. Hình học không dựng được
thì ném `RangeError`. Chiều cao viewport lấy từ [shell R11](site-shell.md#r11-viewport-ổn-định-khi-thanh-địa-chỉ-đổi).

```gherkin
Given viewport 1569×912 (4 cột), 820×912 (3 cột), 891×360 (3 cột, điện thoại ngang) và 360×800 (2 cột, mô tả dài)
When mở cùng một ảnh ngang
Then 1569px: layout split, primary span 3, ảnh hai cột, khung cao theo ảnh, chừa ít nhất 50px ở đáy viewport
And 820px: layout pinterest, primary span 3, ảnh đầy khung hoặc có dải mỗi bên ít nhất 10% khung, với chuột mô tả còn cuộn thì đáy primary cách đáy viewport 25px
And 891px: layout split, primary span 3, ảnh hai cột, info một cột, trên cảm ứng cao theo chữ, related xếp ngay dưới ảnh
And 360px: layout pinterest, primary span 2; cảm ứng: CTA cách đáy viewport 15px, mô tả hiện đủ khi cuộn trang
```

### R3. Info: nhóm, mô tả, CTA

Info (`role="region"`, `tabindex=0`) có breadcrumb phân loại VI/EN, dãy thumbnail ([media-card R6](media-card.md#r6-media-trong-primary)),
mô tả và CTA; không có tiêu đề ảnh. Mô tả căn trái trong vùng cuộn riêng (`role="group"`, `tabindex=0`, nhãn
"Mô tả ảnh" / "Photo description"), cao ít nhất ba dòng hoặc vừa chữ nếu ngắn hơn (R2); chữ dài trên máy có chuột cuộn bên trong bằng wheel,
vuốt, phím mũi tên, `End`; khi còn chữ để cuộn, các input này không cuộn trang. Còn chữ phía trên hoặc dưới thì mép đó mờ về trắng cao một dòng (`data-fade-start`,
`data-fade-end`, chung mask với dãy thumbnail). Thanh cuộn kiểu B theo ngôn ngữ player: rãnh 4px
`rgba(32,33,32,0.16)`, viên 4px `rgba(32,33,32,0.6)` dài theo tỷ lệ chữ đang thấy; chỉ hiện (fade 150ms) khi trỏ chuột vào
hoặc focus bàn phím trong mô tả và khi đang kéo; kéo viên bằng pointer capture. Cảm ứng không có thanh và không cuộn trong khung: mô tả hiện đủ (R2).
Breadcrumb (owner 2026-11-14): cluster (tên rail) › sản phẩm chính, không có cấp gốc, link thật; bấm: đóng detail (push), lọc tại chỗ như rail. Đổi media hoặc card thì mô tả về đầu. CTA `Hỏi giá mẫu này qua Zalo` / `Ask for a price on Zalo` mở Zalo tab mới, chép tên mẫu và link, có dòng chú thích nhỏ ngay dưới ([nút hỏi giá](advertising-inquiry.md#r5-nút-hỏi-giá-ở-trang-mẫu)), nằm trong flow và cuộn theo trang, trên cảm ứng ghim ở đáy màn hình khi đang đọc mô tả (R2); rộng hết cột, chữ bên trái, mũi tên bên phải (owner 2026-12-24); là CTA kinh doanh duy nhất trong info. Cuối related là batch skeleton và CTA cuối masonry, footer không có
khoảng phía trên ([CTA giữa viewport R2, R9](advertising-cta-center-parallax.md#r2-batch-skeleton-dưới-cta-co-giãn)).

```gherkin
Given detail có mô tả dài hơn ba dòng trên desktop
When trỏ chuột vào mô tả rồi nhấn End trong vùng mô tả
Then thanh cuộn hiện, mép dưới hết mờ, mép trên mờ; info và trang không cuộn
And trên cảm ứng không có thanh, mô tả hiện đủ, vuốt dọc trong mô tả cuộn trang
```

### R4. Media primary và nền

`renderPrimaryMedia` đổi ảnh tại chính khung primary: ảnh cũ ẩn ngay, skeleton phủ khung, giải mã xong thì trên PC Flow hóa kính mờ của
ảnh rồi tan ra ảnh trong `0.6s`, không Kính (điện thoại: lớp màu); ảnh có sẵn hay chưa cùng một chuỗi ([loading glass R4](loading-glass-and-page-entry.md#r4-mở-ảnh-tại-chỗ)). Nền vùng dư
là bản sao cover (video dùng poster), phóng `1.12`, ẩn khi không có vùng dư, dịu và tối hơn media (`blur(100px) saturate(0.7) brightness(0.8)`, owner 2026-12-24; trước đó rực hơn media) ở cả nền tĩnh và nền realtime (`BAKED_FILTERS`); Kính phủ đều đặt sau nền. Video tự phát, tắt
tiếng, player kiểu Pinterest ([media-card R6](media-card.md#r6-media-trong-primary)); nút `Xem lớn hơn` hiện cả với video ([player R8](primary-video-player.md)). Hình học
primary và related theo cover của card, không theo media đang xem: đổi media qua dải trượt không làm related xếp lại.

```gherkin
Given primary đang hiện ảnh A, ảnh B đã có trong cache
When bấm card related B
Then A ẩn ngay, skeleton phủ khung primary, Flow hóa kính mờ của B rồi tan ra B trong 0.6s
```

### R5. Suggestion

`selectSuggestions` chọn tối đa bốn tag nhóm `product`, `variant` hoặc `use` có ảnh, mỗi nhãn một nút: tag gắn
trên ảnh trước (sản phẩm đứng đầu), sau đó tag có ảnh cùng nhóm theo thứ tự băm `fnv1a32("<photo>:<tag>")`; tag đang chọn luôn có chỗ. Thứ tự cố định theo photo, không theo
locale; bật, tắt tag không đổi vị trí nút. Mỗi nút một dòng, nhãn VI/EN, `aria-pressed`; nút đang bật nền trắng, chữ và viền
đen, không ảnh. Bấm nút bật tag (bấm lại thì tắt) bằng `replaceTag`: `replaceState`, không thêm entry, giữ ảnh primary, đổi
related; focus về nút. Không có tag nào thì ẩn khối. Mọi layout khối là card đầu related (`rank 0`, cùng solver), không nằm trong info (owner 2026-11-22): `N = 4` ở đầu cột 4, ngang đỉnh primary; `N <= 3` (cả `pinterest` lẫn `split` màn ngang) ở cột trái ngay dưới primary.
Card này ghim theo primary: primary đổi cao thì nó tới chỗ mới trong cùng frame, không motion shuffle hay đi vòng; card related khác giữ motion cũ nhưng đi vòng card này như vòng primary, không lòn dưới nó ([cta-center-parallax R10](advertising-cta-center-parallax.md#r10-card-related-không-đi-qua-primary), owner 2026-11-07). Resize qua hai layout chỉ chuyển cùng node, giữ focus và tag.

```gherkin
Given detail kiosk-posm-07 ở 1440×900 với bốn nút suggestion
When bấm nút "Trưng bày dùng thử" rồi resize xuống 820px
Then URL thêm tag=use-sampling bằng replaceState, history.length không đổi, nút có aria-pressed="true"
And trước và sau resize khối suggestion là card đầu related (1440: cột 4 ngang đỉnh primary), vẫn đúng một khối và nút vẫn bật
And resize 844×390 xuống 844×340 thì mọi frame card suggestion ở cột trái, cách đáy primary đúng một gap
```

### R6. Slideshow suggestion

`masonry/suggestion-slideshow.mjs`: mỗi tag có một bộ tối đa 9 ảnh mang tag, xáo ngẫu nhiên một lần mỗi document
(`suggestionDeck`); ảnh đầu của nút là ảnh đầu bộ. Nhịp theo hero: mỗi ảnh giữ `5s` theo đồng hồ của nút (animation không keyframe; cả cụm khuất khỏi viewport thì mọi đồng hồ cùng dừng, nút lẻ khuất không dừng riêng để nút dưới màn hình điện thoại không lệch sóng), rồi nút chưa bật giải mã ảnh kế rồi đẩy ngang `0.9s` power3.inOut (`EASE.push` của `masonry/motion-tokens.mjs`, không có token CSS; ảnh mới trượt vào từ phải, ảnh cũ lùi `-35%` và tối về opacity `0.4`), ảnh không zoom (owner bỏ 10/10)
(`mountSuggestionSlides`, lõi đồng hồ, sóng và đẩy ngang dùng chung ở `masonry/push-rotator.mjs`); đồng hồ đầu chạy ngay khi mount, nút thứ i trễ `0.4s × i` nên cả cụm chuyển thành sóng; đồng hồ mới trừ phần trễ của poll `200ms` và decode nên sóng không trôi qua các vòng. Lớp tối `0.5` (giữa hai mức `0.4` và `0.6` của Pinterest) chỉ hiện khi ảnh nền của nút đã giải mã (`is-media-settled`), cùng ảnh fade `0.45s` `cubic-bezier(0.16, 1, 0.3, 1)`; lúc chờ chỉ có vệt sáng và nhãn trắng mang bóng D; slideshow giải mã ảnh kế trước khi đẩy nên lớp tối không tắt giữa hai ảnh; hover chuột hoặc focus bàn phím không đổi độ tối, nhãn chạy gạch chân dùng chung
rule với phụ đề portal (`style.css`), ảnh không zoom; nút đang bật không có lớp tối, không gạch chân. Bỏ lượt khi nút đang bật, tab ẩn, khối ẩn, cả cụm ngoài viewport, body `motion-paused`, `dialog` đang mở (viewer, menu; giữ blur nền viewer tĩnh), reduced motion hoặc lượt trước
chưa xong; cụm ra viewport, ẩn tab hay mở `dialog` thì cú đẩy đang chạy dừng. Mọi bộ đều chạy; bộ một ảnh đẩy sang chính nó để vòng lặp tiếp tục. Ảnh nền chưa giải mã xong thì nút chưa bật (runtime gắn `data-media-frame`) có vệt sáng của
[tải ảnh R6](media-delivery.md#r6-vệt-sáng-chờ-ảnh-tĩnh) phủ cả nút, nhãn vẫn đọc được. Đổi ảnh primary thì dọn slideshow cũ.

```gherkin
Given suggestion có nút chưa bật với bộ từ 2 ảnh và một nút đang bật
When chờ 5s
Then nút chưa bật đẩy ngang sang ảnh khác, nút dưới trễ 0.4s kể cả nút dưới mép màn hình điện thoại, ảnh không zoom
And hover nút chưa bật thì nhãn gạch chân, ảnh không zoom 1.15
And nút đang bật giữ nguyên ảnh
```

### R7. Related

`selectRelated`: không tag thì pool và thứ tự theo tầng điểm của [taxonomy R7](advertising-taxonomy.md#r7-related-có-thể-bạn-thích); có tag thì
card mang tag trong các tầng đó trước, rồi card mang tag còn lại theo thứ tự nhóm; pool rỗng thì related trống, không thông báo.
`compileRelatedLayout` xáo trong từng tầng theo seed của lượt duyệt và khóa `related:<photo>:<tag|all>:<tầng>`, xếp bằng
solver của [masonry](advertising-masonry.md#r6-đặt-card-và-chuyển-vị-trí) với các cột của primary đã chiếm sẵn, mọi card related một cột đúng tỷ lệ gốc kể cả ảnh từ tỷ lệ vàng, không cắt ([masonry R5](advertising-masonry.md#r5-hình-học-masonry)): `split` thử đặt
card cạnh primary ở cột 4, hết nửa ngân sách thì xếp dưới primary. Card mount theo cửa sổ ảo (thêm một chiều cao viewport mỗi
phía), giữ card neo và card đang focus; Tab mount card kế. Lần xếp đầu, card đi từ đầu cột tới chỗ; đổi tag, resize chạy
chuyển vị trí `0.4s`, không card nào đi qua primary; cuối related là CTA cuối masonry ([CTA R9, R10](advertising-cta-center-parallax.md#r9-cta-cuối-related-ở-detail)). Card related của ảnh vừa rời mang "Vừa xem" / "Just viewed". Bấm card related lưu neo rồi mở detail
mới (R1, R8). Vào thẳng detail: script đầu `<body>` thêm `body.is-detail` khi URL là trang card hoặc có `?photo=`, nên Layout đầu trang bỏ qua hero và masonry; id không có trong catalog thì runtime bỏ class trước khi đo masonry. Sau đó chia năm task để không task nào quá `50ms` trên A05s cũ: style chế độ ảnh cùng suggestion, primary với related rỗng, solver chạy thử trên vài card cho code nóng, solver related đầy đủ, gắn card related có chuyển động; suggestion nằm trong related chỉ hiện khi solver đặt chỗ. Mở ảnh khác trong trang (bấm card grid hoặc related) đi cùng năm task sau, task đầu chỉ dựng primary (`showPhoto`). Bấm card grid: task của cú bấm chỉ ghi history, primary dựng ở task kế rồi hiện ở task sau nữa (ẩn grid trước khi đổi class body cho style rẻ hơn); đo info một lần cho cả chiều cao tự nhiên và tối thiểu; kính mờ của primary làm bản ảnh 20px và chạy trên canvas Flow ở hai task. Bấm card related: task của cú bấm chỉ lưu neo và chuyển focus khỏi related, entry history mới cùng primary ở task kế. Có `detail.scrollY` hoặc neo cần khôi phục thì primary và related một lượt như cũ.

```gherkin
Given detail ở 1569×912 có ít nhất một ảnh related
When related xếp xong
Then ảnh related đầu nằm ở cột 4, cùng top với primary, không chồng hay mất ảnh
```

### R8. Back, Forward và vị trí cuộn

Mỗi entry giữ state `advertisingBrowse`: nhóm, photo, tag, seed, `grid` và `detail` (`scrollY`, card neo, độ lệch neo, media,
bề rộng viewport). Masonry → A → B là ba entry; tag và nhóm dùng `replaceState`. Scroll ghi vào history tối đa mỗi `300ms`
(Chrome bỏ quá 200 lần ghi trong 10s) và khi `pagehide`; Y cuộn cuối của mỗi entry còn giữ trong bộ nhớ trang nên
Back, Forward ngay sau khi cuộn vẫn về đúng Y dù lượt ghi `300ms` chưa chạy. Back, Forward chỉ đổi query thì `motion.js` giao cho
`handlePopState`, đổi view tại chỗ không veil. Về detail: đặt lại media và `detail.scrollY`; bề rộng viewport đổi thì đặt theo
card related neo. Về masonry: đóng viewer, đánh dấu card vừa xem, khôi phục nhóm, media và `grid.scrollY` (bề rộng đổi thì theo
card neo), focus link card không cuộn. Không clone, không khóa cuộn, không thêm entry hay tham số media vào URL.

```gherkin
Given masonry ở Y0, mở A rồi cuộn detail tới Y1 khác Y0, mở B
When Back, Back, Forward
Then lần lượt về A ở Y1 với media cũ, về masonry ở Y0 lệch tối đa 1 CSS px với focus card A, rồi lại A ở Y1
And không frame nào vẽ ở Y của entry khác
```

### R9. Viewer

Nút `Xem lớn hơn` (ô 36px chỉ icon, [player R7](primary-video-player.md); màn cảm ứng thay bằng chạm ảnh, [viewer chạm R7](advertising-viewer-touch-zoom.md#r7-màn-cảm-ứng-chạm-ảnh-primary-để-mở)) mở `dialog#detail-dialog` bằng `showModal` sau khi khóa cuộn
logic (`createDetailViewer`). Ảnh morph bằng transform từ khung primary tới vừa khung `300ms`, đóng ngược `250ms`,
`cubic-bezier(0.55, 0, 0, 1)`; nền viewer mọi máy là lớp tối `0.85` màu `rgba(32, 33, 32)` cộng blur [Kính](glass-surface.md) `blur(50px) saturate(1.7) brightness(1.04)`;
điện thoại cũng blur ([gate phone Android](scroll-feel.md#r7-trên-60fps-trên-phone-android) đo lại khi có máy), hiện, tắt bằng opacity cùng nhịp; focus vào chính hộp thoại. Viewer không có nút đóng và nút `+`, `−` (owner 2026-11-14): phím `+` (hoặc `=`), `-` bước nấc zoom như wheel (video không zoom, [player R8](primary-video-player.md#r8-mở-lớn-video-trong-viewer)), status phần trăm cho trình đọc màn hình; dãy thumbnail nổi và lề quanh ảnh theo [viewer chạm R8](advertising-viewer-touch-zoom.md#r8-dãy-thumbnail-nổi-và-lề-viewer). Wheel bước nấc zoom quanh con trỏ,
chặn cuộn trang; chuột giữa về vừa khung; Tab xoay vòng nút đang hiện; kéo, phím mũi tên (40px) pan, kẹp theo ảnh đã phóng. Đóng bằng Escape (chỉ
đóng viewer, không rời detail), chạm hoặc click nền (vuốt bắt đầu từ nền không đóng), vuốt dọc ảnh ở fit trên màn cảm ứng, Back hoặc lỗi ảnh (tức thì); đóng thì mở khóa
cuộn, focus về nút mở (resize lúc mở đẩy nút khỏi màn hình thì cuộn tức thì cho nút về giữa). Đổi ảnh primary hay về masonry thì đóng viewer. Nút `Xem lớn hơn` không bao giờ bị khóa, icon phóng to đứng yên (owner 2026-11-14, bỏ khóa và vòng loading của 2026-11-11): ảnh primary chưa tải xong thì viewer vẫn mở ngay, ảnh chờ dưới lớp chờ của viewer ([media-card R6](media-card.md#r6-media-trong-primary)); viewer không bao giờ hiện ảnh của lần mở trước: đóng viewer thì ảnh trong viewer bị gỡ `src` (owner 2026-11-11). Viewer mở thì khung primary dưới nền chỉ còn zoom blur phủ kín, kể cả media vừa khít khung, không
còn media sắc nét; video là frame lúc mở, đứng yên. Pinch, xoay, chạm, nấc zoom liên tục: [viewer chạm](advertising-viewer-touch-zoom.md).

```gherkin
Given detail đã cuộn tới Y1
When bấm "Xem lớn hơn", wheel lên một nấc, nhấn Escape
Then viewer mở bằng morph, zoom quanh con trỏ, trang không cuộn
And Escape đóng viewer về khung primary, URL vẫn là detail, scroll là Y1, focus ở nút mở
```

### R10. Navbar và Escape trên detail

Click chính vào mục Advertising trên navbar hoặc tiêu đề menu khi đang ở detail gọi `navigateQuery(href, {reason: "navbar"})` (`motion.js`) → `returnToGrid`: push entry masonry nhóm khách chọn trên rail trước khi mở ảnh (`grid.category`), xóa photo, tag; ảnh vào thẳng về All. Còn ở A mở từ masonry thì A về độ lệch cũ; sang B cùng nhóm hoặc vào thẳng thì B ở giữa viewport, mang "Vừa xem"; B khác nhóm thì về A. Back vẫn về detail. Click có phím bổ trợ đi theo trình duyệt. Escape khi không viewer, menu: ảnh vào thẳng (`directPhotoRootId`) thì `escapeDirectPhoto` thay entry bằng masonry nhóm của ảnh, focus card đó; còn lại `history.back()`. All không photo: bấm lại navbar cuộn về 0 ([masonry R3](advertising-masonry.md#r3-filter)). Detail không có nút quay lại trên mọi máy (owner 2026-11-23 bỏ nút `←` góc trên trái): rời detail bằng Back của trình duyệt, vuốt quay lại hoặc Escape như trên.
Detail không có hero nên header luôn ở dạng thu gọn của [shell R2](site-shell.md#r2-header-tone-thu-gọn-lockup-và-nav-desktop) (`is-collapsed`, nền trắng, viền) ở mọi `scrollY`. Mở detail từ masonry thì lockup FLIP như khi cuộn; đóng về masonry thì header theo `scrollY` của masonry. Ẩn, hiện theo chiều cuộn ([shell R3](site-shell.md#r3-header-trôi-theo-trang)) giữ nguyên; R2 tính phần dưới header theo cao dạng thu gọn.

```gherkin
Given masonry nhóm Kiosk & POSM mở A, A mở related B cùng nhóm
When bấm Advertising trên navbar
Then URL là /advertising-products/standee-ke-trung-bay/, rail sáng nhóm đó, history thêm một entry, card B ở giữa viewport mang "Vừa xem"

Given /advertising-products/p/kiosk-posm-07/ vào thẳng ở 390×844, scrollY 0
When cuộn xuống 400px rồi cuộn ngược về 0, sau đó đóng detail về masonry ở scrollY 0
Then header luôn is-collapsed, nền trắng, cao 91px khi ở detail (padding 20px của phone dọc, card #1430); về masonry thì bỏ is-collapsed
```

### R11. VI/EN

Đổi ngôn ngữ trên detail đi tại chỗ ([shell R5](site-shell.md#r5-đổi-ngôn-ngữ-và-ghi-nhớ)): sự kiện `languagechange` dựng lại
detail cùng photo, tag, entry, media đang xem; đổi nhãn nhóm, mô tả (cuộn về đầu), nhãn suggestion, aria, alt viewer. Link
ngôn ngữ luôn trỏ trang card và `tag` hiện tại (`syncLocaleLinks`); seed theo [masonry R4](advertising-masonry.md#r4-thứ-tự-ngẫu-nhiên-theo-lượt-duyệt).

```gherkin
Given detail VI kiosk-posm-07 với tag use-sampling
When chuyển sang EN
Then URL là /en/advertising-products/p/kiosk-posm-07/?tag=use-sampling
And cùng ảnh primary và nút đang bật, chữ tiếng Anh, history.length không đổi
```

### R12. Reduced motion

`prefers-reduced-motion: reduce`: đổi ảnh primary tức thì, không Kính; related đổi vị trí tức thì; slideshow đứng yên, thanh
tải tĩnh; viewer mở, đóng, zoom tức thì nhưng nút, wheel, phím, pan vẫn dùng được. URL, history, scroll, focus như R1–R11.

```gherkin
Given trình duyệt bật reduced motion
When mở detail, bấm suggestion, mở rồi đóng viewer
Then không animation nào chạy; state, URL, scroll và focus giống khi có motion
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| DOM hook | `[data-detail-view]` với `data-detail-id`, `-layout` (`split`/`pinterest`), `-glass`, `data-masonry-primary-span`; body `is-detail`, `data-detail-active` | Runtime ghi (R1, R2); CSS, test đọc |
| DOM hook | `[data-detail-primary\|image\|video\|background\|audio-toggle\|expand\|info\|category\|description-box\|description-scroll\|description\|description-bar\|cta\|player]` | Markup `index.html`, runtime điền (R2–R4) |
| DOM hook | `[data-detail-suggestion]`, `[data-masonry-suggestion-tag]` (`aria-pressed`), `[data-masonry-suggestion-image-layer]`; `[data-detail-related-grid]`, `[data-masonry-related-card]`; mọi item masonry thêm `[data-masonry-item]` (id card, gợi ý là `advertising-suggestion`) và `[data-masonry-kind]` (`photo`, `video`, `multi`, `suggestion`) | Suggestion, slideshow, related (R5–R7) |
| DOM hook | `dialog#detail-dialog`, `data-viewer-state` (`opening`/`closing`) | Viewer (R9) |
| CSS var | `--detail-top`, `-primary-width\|height`, `-image-width\|height`, `-image-zone-width\|height`, `-description-width\|height`, `-internal-gap` | `layoutRelated` ghi, `detail.css` đọc (R2) |
| URL | `/advertising-products/p/<id>/` cho card, path nhóm hoặc sản phẩm cho bộ lọc, tùy chọn `?tag=` (`serializeBrowseLocation`) | URL chuẩn (R1) |
| Storage | history state `advertisingBrowse`: `category`, `photo`, `tag`, `seed`, `directPhotoRootId`, `grid`, `detail` | Theo entry (R8, R10) |
| Hàm public | `parseBrowseLocation`, `selectSuggestions`, `selectRelated`, `compileRelatedLayout`, `createBrowseHistoryController` (`masonry/runtime.mjs`); `computeDetailGeometry` (`masonry/layout.mjs`) | Thuần, test unit gọi (R1, R2, R5, R7, R8) |
| Hàm public | `suggestionDeck(key, cards)`, `mountSuggestionSlides(root, {cards, createImage, isReduced, signal})` → cleanup | Slideshow (R6) |
| Hàm public | `createDetailViewer` (`masonry/detail-viewer.mjs`): `close`, `popState`, `slideTo`, `setRecord`, `cleanup` | Viewer (R9) |
| Hàm public | `window.TruongThinhMasonry.navigatePhoto`, `navigateQuery(href, {reason})`, `handlePopState`, `captureDetail`, `replaceTag` | `motion.js` gọi (R8, R10) |
| Event | `site:layout` (phát sau khi dựng detail), `languagechange`, `site:scroll` | Shell, R11, R6 |

Code detail nằm trong file của spec khác: `masonry/runtime.mjs`, `masonry/layout.mjs` ([masonry](advertising-masonry.md)), `masonry/detail-viewer.mjs` ([viewer chạm](advertising-viewer-touch-zoom.md)), `detail.css` ([trang con](detail-pages.md)), `motion.js` ([shell](site-shell.md)); sửa hành vi detail ở đó thì cập nhật cả spec này.

## UI

[Primary](../../../design-system/components/Primary/README.md), [Suggestion](../../../design-system/components/Suggestion/README.md), [Viewer](../../../design-system/components/Viewer/README.md), [Vệt sáng](../../../design-system/components/LoadSweep/README.md),
[Kính](../../../design-system/components/Glass/README.md), [motion detail](../../../design-system/motion.md#suggestion-và-detail).

## Kiểm tra

Unit `node --test <file>`; E2E cần `pnpm dev`, `BASE_URL`. `CASE=<tên>` chạy một ca của `advertising-photo-transitions.e2e.mjs` (do [viewer chạm](advertising-viewer-touch-zoom.md) giữ).

| R | Test hoặc command |
| --- | --- |
| R1 | `advertising-products-history.test.mjs` (parse, URL chuẩn); `CASE=m02b-grid-detail-no-clone-no-jump`, `m02b-direct-reload-cover` |
| R2 | `advertising-photo-layout.test.mjs` (span, split, lề dưới, dải zoom blur 0 hoặc từ 10%, mô tả hiện đủ trên cảm ứng, cao thêm); `site-media-card-media-text.e2e.mjs` (cảm ứng: mô tả dài nhất của card hiện đủ, đổi media thì related đứng yên); `advertising-full-span-p72.e2e.mjs`; `advertising-primary-p14.e2e.mjs` (ảnh và chữ nằm trong primary; soft: trần 28%, khoảng dưới header, phần related ló ra); `TT_SOFT=1 PHOTO_VIEW_P13_GEOMETRY_ONLY=1 node tests/site/detail-view.e2e.mjs` (hình học px là baseline soft, R20 của [ci-test-suites](../shared/ci-test-suites.md)) |
| R3 | `advertising-suggestion-info.e2e.mjs` (vùng cuộn khi chữ 200%); `advertising-primary-p14.e2e.mjs` (CTA, chữ vừa, cuộn tới cuối); `site-media-card-m02a.e2e.mjs` (thanh hover, mép mờ, cảm ứng không thanh); `site-media-card-media-text.e2e.mjs` (đổi media thì mô tả về đầu) |
| R4 | `CASE=delayed-image-resize-latest-wins`; test của [loading glass](loading-glass-and-page-entry.md#kiểm-tra) |
| R5 | `advertising-suggestion-layout.e2e.mjs` (bốn chỗ giữ tag khi bật, tắt tag; soft: một cột bốn hàng, nút trong card, hình học chỗ); `advertising-suggestion-conditional.e2e.mjs` (split, pinterest, resize); `advertising-suggestion-info.e2e.mjs`; `CASE=related-suggestions-replace-state` |
| R6 | `advertising-suggestion-motion.e2e.mjs` (soft gate); `advertising-products-random-order.test.mjs` (`mountSuggestionSlides`; soft: đẩy 900ms, giữ 5000ms, không zoom) |
| R7 | `advertising-products-random-order.test.mjs`, `advertising-products-static.test.mjs` (pool, seed); `advertising-one-column.test.mjs`; `advertising-single-related.e2e.mjs` (một related dưới primary; soft: cách suggestion 35px, thẳng cột, không nhảy lần hai); `CASE=related-selected-card-shuffle-cleanup`, `p13-position-stuffing-and-remount`, `related-tap-defers-related`; `pnpm qa:related-scroll` (giả lập và Android qua adb) |
| R8 | `advertising-products-history.test.mjs` (history controller); `CASE=m02b-entry-media-and-scroll-back-forward`, `m02b-related-history-just-viewed-and-scroll`, `history-entry-scroll-offscreen-morph`, `history-grid-scrollbar-resize`, `rapid-related-and-back-mid-morph` |
| R9 | `PHOTO_VIEW_CONTROLS_ONLY=1 node tests/site/detail-view.e2e.mjs` (gồm `viewer:resize-focus`; soft: nhịp WAAPI mở, đóng, zoom 200ms); `CASE=viewer-control-affordances`, `viewer-backdrop-swipe-stays-open`, `viewer-morph-lock-handoff`, `morph-backdrop-lifecycle`; `site-media-card-m02a.e2e.mjs`: khung primary dưới viewer ảnh và video chỉ còn zoom blur, đóng thì media hiện lại |
| R10 | `advertising-products-history.test.mjs` (`returnToGrid`, `escapeDirectPhoto`); `CASE=navbar-keeps-picked-group node tests/site/advertising-photo-transitions.e2e.mjs`; `advertising-return-p74.e2e.mjs` (Back khôi phục cuộn trong 200px, card trong màn, giữ nhóm; Escape lùi một bước; soft: logo FLIP, cuộn lệch 1px, card lệch 2px, CTA và footer px); `header-clearance.e2e.mjs` (ảnh primary của photo detail không bị header che, 390px và 1440px); `TT_E2E_P13_NAVBAR_ONLY=1 node tests/site/site.e2e.cjs` |
| R11 | `CASE=active-photo-locale-switch` |
| R12 | `advertising-primary-p14.e2e.mjs` (reduced motion tắt GSAP; thời lượng transition 0: soft); `reduced-motion-live.e2e.mjs` (bật reduced motion lúc trang mở thì slideshow gợi ý dừng); `advertising-suggestion-motion.e2e.mjs` |

## Gate còn mở

Gate thiết bị theo card kiểm thiết bị trong Issues.

- Landscape VI `Y=2` trên emulator FAIL, phone thật `Y=0`, owner giữ FAIL kèm ghi chú; 17 ca ép viewport desktop 1010 đến 1569px lên phone FAIL, chưa
  kết luận, cần đối chiếu Chromium PC, cùng [shell](site-shell.md#gate-còn-mở). Máy PC.
- Safari iPhone thật chưa kiểm detail, history, viewer (control trong safe area), slideshow; WebKit desktop không thay. Owner, máy PC.
- Owner chưa xem detail VI và EN trên máy mình: primary ở 920→1165px và ảnh dọc 954×910, suggestion, slideshow, related, Back, navbar. Owner.
- Hiệu năng mở detail trên SM-A047F chưa đạt: p95 trên `100ms` và còn long task trên `50ms` ở lượt mở đầu (task hiện
  detail, mount related, Masonry, LazySizes); vào lại detail không còn long task. Máy PC.
- `advertising-photo-transitions.e2e.mjs`: `m02b-grid-detail-no-clone-no-jump` và `p13-position-stuffing-and-remount`
  flaky trên Chromium (chạy riêng PASS); L06 cần CDP nên chỉ Chromium. Main xử lý.
