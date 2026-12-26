---
title: Kính dùng chung cho mọi bề mặt glass
status: live
source:
  - src/site/masonry/glass-surface.mjs
  - src/site/masonry/grain.mjs
  - src/site/masonry/grain-worker.mjs
tests:
  - tests/site/soft/glass-surface.test.mjs
  - tests/site/advertising-audit.test.mjs
  - tests/site/soft/glass-surface.e2e.mjs
updated: 2026-12-26
---

# Kính dùng chung cho mọi bề mặt glass

## Mục đích

Mọi bề mặt glass của trang Advertising dùng một component Kính: nhòe tăng dần
thật qua nhiều bậc, màu trắng theo cùng hình, hạt nhiễu mịn và màu sau kính rực
hơn, để vùng chuyển từ nét sang nhòe không còn ranh giới. Số do owner chốt trên
bản chạy thử [Kính Trường Thịnh](https://claude.ai/artifact/3cmMiPqYxMMq9LAWCHwujH)
(phiên bản 4). Giá trị nhìn thấy ở
[Design System](../../../design-system/components/Glass/README.md).

## Hành vi

### R1. Một component, hai dạng

Mọi bề mặt glass dùng cùng một component Kính, cùng markup và CSS; không bề
mặt nào tự viết `backdrop-filter`. Component có hai dạng:

| Dạng | Bề mặt |
| --- | --- |
| Cung | Kính cuối masonry Advertising, nền cho cụm CTA trên batch skeleton |
| Phủ đều | Vùng dư quanh ảnh primary khi ảnh contain còn chỗ trống. Không bề mặt nào hiện hay tan Kính (R6) |

Nền tối của viewer phóng to (`.detail-dialog::backdrop`) là lớp làm
tối để xem ảnh, không phải component Kính ([detail R9](advertising-detail.md#r9-viewer)).

```gherkin
Given trang Advertising có kính cuối masonry và primary đang mở
When đọc CSS đang áp dụng của các lớp kính
Then mọi lớp kính thuộc component Kính, cùng bộ custom property
And không phần tử nào ngoài component Kính có backdrop-filter
```

### R2. Dạng cung: nền cho cụm CTA, nhòe tăng dần

Kính dạng cung làm nền cho cụm chữ ở [khu cuối trang](site-shell.md#r14-khu-cuối-trang) (tiêu đề, thanh tìm nếu có, nút "Trao đổi ý tưởng"). Khoảng nửa trên của khu không có
kính: các ô Flow nét, thấy rõ chuyển động; từ ngay trên tiêu đề xuống thì kính đi dần từ rõ sang mờ, thấy được bằng mắt, rồi trắng ở đáy (owner 2026-12-26: "phần phải thấy được cỡ
1/2 nền phía dưới là các card flow ko bị che bởi kính mờ", "phải làm sao cho thấy các lớp kính chuyển từ kính mờ -> rõ"; thay bản 2026-12-25 để ô tan hết trước khu cuối).

Biên kính là một cung tròn, tâm ở giữa theo chiều ngang và nằm dưới batch.
Độ nhòe tăng liên tục từ mép dải vào trong, không có đoạn phẳng. Số lớp cố định theo loại máy, không đo fps, và
lúc cuộn hay dừng máy dùng cùng số lớp, không thay bằng ảnh nhòe dựng sẵn.

- **PC** (owner 2026-11-01): chín bậc nhòe tăng dần đi từ mép ngoài dải (ngay trên tiêu đề), qua biên cung, lấn
  vào trong cung một đoạn bằng `1/3` bề rộng dải (owner 2026-11-01 chọn lấn sâu để vùng lõi 100px nhỏ lại, trước là `1/9`). Mức tăng theo cấp số nhân từ `4.5px` tới trần `100px`, `4.5 × (100 / 4.5)^(i / 8)` (`ARC_DESKTOP_LEVELS`, `masonry/glass-surface.mjs`). Quãng từ mép ngoài tới cuối đoạn lấn
  chia chín phần bằng nhau, bậc `i` đạt mức của nó ở cuối phần `i`; bậc kề chồng mép `0.3` phần để mắt không thấy ranh giới hay
  bóng ma hai lớp. Từ cuối đoạn lấn vào trong, cả vùng trong cung (lõi, gồm vùng trắng tuyệt đối R3) nhòe đều `100px`.
- **Phone** (`pointer: coarse` hoặc có touch) 1 lớp: lõi `100px`, để chữ CTA
  không bị mép khung Flow cắt qua (owner 2026-11-23; trước lõi `28px`). Từ 2026-12-25 lõi tự tan qua hết dải thay bậc band `100px` thứ hai: nhìn như cũ, bù cho phần kính cao thêm. Mask của lõi giảm về 0 ở mép ngoài dải.
  Phone thêm bậc đều rơi gate R7; kính PC đủ 10 lớp trên A04s chỉ khoảng 19 fps.
- Mép mask mỗi bậc (đặc tới trong suốt) đi theo smoothstep qua 7 điểm dừng thay một đoạn thẳng, nên không thấy vạch nơi bậc bắt đầu hay đủ.

Các lớp blur xếp chồng thì cộng dồn (đo trên Chromium: hai lớp `6px` bằng một lớp `8.5px`), nên mỗi bậc chỉ thêm phần tăng
`sqrt(L² - L_trước²)`.

Số đo ở vị trí cuộn cuối trang, khi parallax của CTA bằng 0. Cụm CTA tính từ
mép trên tiêu đề tới đáy nút. Các lớp kính chạy quá đáy batch `2px` để không lộ mép khi làm tròn
subpixel; footer xếp trên kính nên đường kẻ trên cùng của footer luôn hiện.

| Giá trị | Số đã chốt |
| --- | --- |
| Mép ngoài dải ở trục giữa, phía trên là vùng rõ | mép trên tiêu đề - `0.15` × chiều cao cụm CTA; hai mép màn thấp hơn khoảng `1/28` bề rộng viewport theo cung |
| Bán kính | `3.5` × bề rộng viewport |
| Đoạn chuyển từ rõ sang mờ hẳn | `0.7` × chiều cao cụm CTA; PC gồm cả đoạn lấn `1/3` bề rộng dải vào trong cung |
| Vòng tint | đỉnh ở mép trên tiêu đề + `0.05` × chiều cao cụm CTA (đỉnh chữ hoa dòng đầu, để chữ đọc được trên ô tối), cùng tâm với cung |
| Vùng trắng tuyệt đối | `0.35` × bề rộng card |
| Trần nhòe | `100px`: PC đạt ở cuối đoạn lấn, phone ở biên cung; từ đó đều tới vòng trắng tuyệt đối |

Ba giới hạn tự động: mép ngoài dải không cao hơn đỉnh khu cuối,
nên Kính không bao giờ phủ ảnh thật; đỉnh vòng tint dời lên nếu cần để cách đáy
batch ít nhất hai lần vùng trắng tuyệt đối; bán kính tăng lên nếu cần, để vòng tint
cách hai góc đáy batch ít nhất một vùng trắng tuyệt đối và hai góc đó vẫn trắng
tuyệt đối (R3).

```gherkin
Given trang Advertising cuộn tới cuối masonry
When người xem nhìn từ card skeleton đầu tiên xuống cụm CTA
Then khoảng nửa trên của khu cuối là ô Flow nét và chuyển động, từ ngay trên tiêu đề xuống thấy rõ ô chuyển dần từ nét sang mờ
And PC: độ nhòe tăng liên tục qua chín bậc từ mép ngoài dải, đạt 100px ở 1/3 bề rộng dải bên trong cung rồi đều 100px, không thấy ranh giới hay bóng ma hai lớp
And phone chỉ có 1 lớp
And khi bật chuyển động, mép card dưới lõi cung nhòe như khi giảm chuyển động
And ảnh thật không bị phủ
```

### R3. Màu trắng theo cùng cung

Lớp phủ trắng của kính đi theo các cung đồng tâm với biên kính: bằng `0` ở mép ngoài dải (hạt nhiễu R4 thu theo cùng mép) để ô phía trên giữ nguyên màu, đạt tint `0.55` ở vòng tint
đầu tiêu đề (R2), vào trong tăng tới trắng tuyệt đối ở vòng tròn đi qua hai
góc đáy batch (owner 2026-12-26). Hai đoạn chuyển dùng smoothstep để không gãy ở vòng tint. Áp cả PC và phone, không thêm lớp nào. Quy tắc đáy trắng tuyệt đối của
[skeleton R6](advertising-skeleton.md#r6-cta-kính-và-footer-trên-batch)
giữ nguyên.

```gherkin
Given kính dạng cung
When so đường đồng mức của độ nhòe và của màu trắng
Then đường đồng mức của trắng và của độ nhòe cùng là các cung đồng tâm; trắng và độ nhòe cùng bắt đầu từ mép ngoài dải
And từ đáy batch trở xuống mỗi kênh màu lệch trắng tối đa 1/255
```

### R4. Hạt nhiễu mịn

Kính có lớp hạt nhiễu đơn sắc tĩnh, độ đậm `3%` (độ lệch lớn nhất trên tông
giữa), để che sọc màu (banding) ở dải trắng lớn và cho cảm giác kính mờ. Lớp
hạt hòa trộn `overlay` và ở dạng cung mờ dần về 0 tới vòng trắng tuyệt đối, nên
vùng trắng tuyệt đối (R3) giữ nguyên trắng. Hạt nhiễu không chuyển động; một
hạt bằng một pixel thiết bị. Ảnh hạt vẽ một lần cho cả trang, trong Worker
(`OffscreenCanvas`, A04s: vẽ trên luồng chính tốn 50-60ms kể cả dọn rác), không trong
task dựng Kính đầu tiên. Thiếu Worker hoặc `OffscreenCanvas`, hay Worker lỗi, thì vẽ trên
luồng chính ở task rảnh riêng (`requestIdleCallback`, thiếu thì `setTimeout`). Hai cách
cho cùng pixel. Kính hiện không hạt tới lúc ảnh hạt xong.

Dạng cung dùng cùng nhiễu ở dạng hạt trắng, hòa trộn thường, opacity `0.12`:
trên kính sáng nó làm sáng `0.12 × nhiễu × (1 - nền)`, đúng bằng overlay, và
tint bớt `0.06` trắng trung bình của hạt nên màu trung bình giữ đúng R3. Lý do:
khi trang cuộn bằng chuyển động, Chromium bỏ nhòe của các bậc nằm dưới một lớp
có hòa trộn, nên mép card skeleton lộ nét trong cung.

```gherkin
Given phone Android mở cuối masonry
When chụp màn hình dải chuyển sang trắng
Then không thấy sọc màu
And vùng trắng tuyệt đối không có hạt nhiễu
```

### R5. Màu sau kính rực hơn

Kính tăng độ bão hòa của nội dung phía sau lên `1.7`, độ sáng
`1.04`, tint trắng alpha `0.12`. `saturate()` và `brightness()` nhân dồn qua
các bậc, nên mỗi bậc của dạng phủ đều (ba bậc) nhận căn bậc ba của giá trị tổng và độ rực tăng cùng độ
nhòe. Dạng cung chỉ blur, bão hòa và độ sáng bằng `1`: lõi chồng các bậc viền trong dải chuyển tại cung nên màu tăng
hai lần thành gờ đậm dọc cung; tint của nó theo R3. Kính nền primary không có bậc nhòe; ảnh nền dưới nó tự nhòe và dịu hơn media, không rực
hơn ([detail R4](advertising-detail.md#r4-media-primary-và-nền), owner 2026-12-24).

### R6. Không hiện hay tan

Không bề mặt nào hiện rồi tan Kính (owner 2026-11-12): ảnh card và primary lộ qua kính mờ vẽ trên canvas Flow
([Skeleton chờ ảnh R2](loading-glass-and-page-entry.md#r2-lộ-ảnh-khi-tải-xong)), khung batch skeleton vào viewport chỉ mờ dần
([skeleton R4](advertising-skeleton.md#r4-vào-viewport-và-vòng-lặp)). Lý do: Skia biên dịch shader của Kính lần đầu dùng, một khung GPU
40 đến 106ms giữa lượt lộ hàng loạt trên PC owner (3b.2 lượt 5 đến 7). Kính là bề mặt đứng yên (R1).

```gherkin
Given trang Advertising, ảnh tải chậm
When card, primary và khung batch hiện
Then không phần tử nào mang data-glass-reveal
```

### R7. Hiệu năng và trình duyệt

Gate điện thoại của [Skeleton chờ ảnh](loading-glass-and-page-entry.md) R9
trên phone Android khi cuộn tới kính dạng cung:
gate [phone Android trên 60fps](scroll-feel.md#r7-trên-60fps-trên-phone-android) (trên `60fps`). Nếu số bậc làm rơi gate,
báo owner kèm số đo trước khi đổi số bậc. Số lớp theo loại máy (R2).
Kính phone `100px` (owner 2026-11-23, A04s máy mát, layer `ChromeChildSurface`): đứng yên ở CTA `60fps` như kính `28px` cũ; vuốt qua batch
`56fps` so với `66fps`, owner chấp nhận để chữ CTA không nhiễu. Trần
`100px` của ảnh nền primary chưa đo trên phone Android. Card chờ ảnh không đặt Kính thường trực (A04s kéo trang chỉ 9 đến 11 FPS),
và không bề mặt nào hiện hay tan Kính (R6). Có tiền tố
`-webkit-backdrop-filter` cho Safari; WebKit trên cloud không vẽ
`backdrop-filter`, nên Safari kiểm trên iPhone thật. Không có khúc xạ, viền
sáng hay đổ bóng.

Diện tích blur trên màn (tổng chiều cao phần thấy của các lớp chia chiều cao màn, trang Công trình, trước và sau 2026-12-25): 390×844 đứng ở cuối trang 0,92 xuống 0,70, lúc lướt qua dải nhiều nhất
0,92 lên 1,0 nhưng một lớp thay hai; 1440×900 đứng 3,83 xuống 1,07, nhiều nhất 3,83 xuống 3,61. Fps trên máy thật chưa đo lại.

PC chín bậc dải (R2): trace Chrome trên máy PC owner khi cuộn tới cung, dưới `60fps` thì báo owner kèm số đo, không tự bớt bậc.

### R8. Giảm chuyển động

Kính dạng cung là bề mặt tĩnh, giữ nguyên khi giảm chuyển động.

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| DOM | `.glass-surface` với `data-glass-shape="arc"` hoặc `"even"` | Component Kính; `aria-hidden`, không nhận pointer; không có opacity, mask hay filter để các bậc còn thấy trang phía sau |
| DOM | `i.glass-surface__step`, rồi `i.glass-surface__tint`, `i.glass-surface__grain` | Dạng cung: một bậc `glass-surface__step--full` làm lõi trong cung (ở đó các bậc đều đủ), rồi các bậc chỉ phủ dải (PC chín, phone không có: lõi tự tan qua dải); lõi chuyển sang các bậc qua `160px` bên trong cung nên không thấy đường nối (`48px` lộ một vệt cung trên PC khi không còn lớp trắng che, 2026-12-25): nửa ngoài lõi hiện dần khi các bậc còn đủ, nửa trong các bậc tắt dần khi lõi đã đủ, nên trang nét không lọt qua chỗ cả hai cùng mờ dần; dạng phủ đều đứng yên một bậc `glass-surface__step--full` (nhìn như ba bậc chồng, nhẹ hơn); kính phủ đều quanh primary không có bậc, chỉ tint và hạt nhiễu, còn ảnh nền primary tự mang `filter: blur(100px) saturate(1.7) brightness(1.04)` vì Chrome chụp backdrop theo từng raster tile khi chụp thumbnail lúc rê chuột lên tab, kẹp blur ở mép tile và để lại đường nối tới lần repaint đầy đủ. Chỉ lớp bậc có `backdrop-filter`; mọi lớp `z-index: 1` |
| CSS | `detail.css`, mục Kính | Phần tăng blur từng bậc (`--glass-step-blur`, đếm bằng `nth-last-child` để lõi đứng trước không làm lệch): ba bậc `16.07`, `54.84`, `82.07px` (mức `16.07`, `57.14`, `100px`), chín bậc PC do runtime đặt inline; `--glass-saturate`, `--glass-brightness` (tổng, cho bậc đủ) và `--glass-step-saturate`, `--glass-step-brightness` (mỗi bậc) trên `.glass-surface` là `1.7`, `1.04`, `1.1935`, `1.0132`, dạng cung cả bốn bằng `1`; `.glass-surface__step--full` là `blur(var(--glass-full-blur))` với tổng đó, `100px`, cả lõi dạng cung mọi máy (R2); tint, hạt nhiễu `overlay` opacity `0.06`; dạng cung hạt trắng `--glass-grain-white` hòa trộn thường opacity `0.12` (R4) |
| CSS | `--glass-grain`, `--glass-grain-size` trên từng `.glass-surface` | Hai ảnh hạt nhiễu 160×160 cùng nhiễu, xám cho overlay và trắng theo alpha cho dạng cung (`--glass-grain-white`), sinh một lần bằng canvas, một hạt một pixel thiết bị; đặt trên kính, không trên `html`, để ảnh tới muộn chỉ tính lại style của kính |
| Runtime | `masonry/glass-surface.mjs` | `createGlassSurface(shape, steps)` (mặc định cung PC 9, phone 0, phủ đều 1); `arcGlassGeometry()` tính đỉnh, bán kính, dải, các vòng trắng và ba giới hạn; `desktopArcSteps({radius, band})` mức nhòe và bán kính bật, tắt của chín bậc PC; `layoutArcGlass()` đặt hộp và mask của lõi, các bậc và màu trắng; mỗi hộp bậc chạy quá mask một sigma của mức blur (rộng hơn không đổi pixel nào quá 3/255, mà mỗi hàng thêm là một hàng phải blur mỗi frame); số lớp theo loại máy (R2): PC lõi và 9 bậc band, bậc nhòe ít hết sớm hơn để bớt hàng phải blur; phone chỉ lõi |
| Runtime | `masonry/grain.mjs`, `masonry/grain-worker.mjs` | `grainImages()` tạo hai ảnh hạt (xám, trắng) dùng chung; Worker vẽ ra hai PNG bằng `OffscreenCanvas`, lỗi thì trả `null` để trang vẽ trên luồng chính (R4) |
| Runtime | `masonry/runtime.mjs` | Gắn kính cung vào `.masonry-section`, đo cụm CTA và batch mỗi lần dựng skeleton; gắn kính phủ đều sau nền primary, CSS bật theo `data-detail-glass` |

## UI

[Kính trong Design System](../../../design-system/components/Glass/README.md).

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1–R5 | `node tests/site/soft/glass-surface.test.mjs` (CSS, hình học, chín mức và vị trí bậc PC); `node tests/site/soft/glass-surface.e2e.mjs` (Chromium, `BASE_URL`: chín bậc, nhòe đạt trần và trắng bằng 0 ở đỉnh khu cuối); `advertising-continuation.e2e.mjs` (blur của lõi và các bậc) |
| R6 | `glass-surface.test.mjs` (runtime không còn Kính reveal); `removed-features.test.mjs` (không file nào của site sinh lại `data-glass-reveal`); `glass-surface.e2e.mjs` (primary chậm, related, Back vẫn lộ ảnh); `image-loading-frame.e2e.mjs` (P9: primary lộ qua kính mờ của ảnh); `advertising-continuation.e2e.mjs` (khung batch vào viewport mờ dần `0.6s`, không Kính) |
| R7 | đo qua CDP trên phone Android thật; script đo chưa vào repo |
| R8 | `glass-surface.e2e.mjs`, ca giảm chuyển động |

## Gate còn mở

- Safari trên iPhone thật chưa kiểm.
