// Advertising taxonomy data (spec advertising-taxonomy R1, R2): clusters, products, slugs and VI/EN text. What is written here holds until
// the CMS changes the taxonomy for the first time; from then on the record of the CMS holds, and the build and the CMS set it (setTaxonomy).
// The internal id is the EN slug at creation time; if a slug changes later the id is kept. Array order is rail order.
// railVi, railEn: short names on the rail (owner chose 2026-10-17); h1, kicker and SEO title still use the full label,
// title.
// legacySlug is the old group slug, so an old `?category=` still filters the right cluster (R4).
// The R5 threshold (owner 2026-11-10) counts the media attached to a product: from this threshold a product has a chip in its cluster's chip row
// and always has its own page; below the threshold it has no chip and no page.
export const ADVERTISING_PRODUCT_THRESHOLD = 5;

const CLUSTERS = [
  {
    id: "signage", slugVi: "bang-hieu-quang-cao", slugEn: "signage", legacySlug: "signage-raised-letters",
    labelVi: "Bảng hiệu, chữ nổi & hộp đèn", labelEn: "Signage, raised letters & light boxes",
    railVi: "Bảng hiệu", railEn: "Signage",
    titleVi: "Bảng hiệu quảng cáo, chữ nổi, hộp đèn | Trường Thịnh",
    titleEn: "Shop signs, raised letters and light boxes | Trường Thịnh",
    descriptionVi: "Bảng hiệu alu, mặt dựng, chữ nổi inox, mica, hộp đèn và biển vẫy cho cửa hàng, văn phòng. Khảo sát, sản xuất, lắp đặt tại Vĩnh Long và miền Tây.",
    descriptionEn: "Aluminium signs, facades, raised letters, light boxes and projecting signs for shops and offices, built and installed in Vĩnh Long and the Mekong Delta.",
    introVi: "Trường Thịnh khảo sát mặt tiền, thiết kế và thi công bảng hiệu alu, mặt dựng, chữ nổi, hộp đèn và bảng vẫy, từ cửa hàng nhỏ đến tòa nhà. Phục vụ Vĩnh Long (gồm Bến Tre, Trà Vinh cũ), Cần Thơ, Đồng Tháp và các tỉnh miền Tây.",
    introEn: "Trường Thịnh surveys the frontage, then designs and builds aluminium signs, facades, raised letters, light boxes and projecting signs, from small shops to whole buildings. We serve Vĩnh Long (including former Bến Tre and Trà Vinh), Cần Thơ, Đồng Tháp and the wider Mekong Delta.",
  },
  {
    id: "displays-booths", slugVi: "standee-ke-trung-bay", slugEn: "displays-booths", legacySlug: "kiosk-posm",
    labelVi: "Standee, backdrop, kệ trưng bày & gian hàng", labelEn: "Standees, backdrops, displays & booths",
    railVi: "Trưng bày", railEn: "Displays",
    titleVi: "Standee, backdrop, kệ trưng bày, gian hàng hội chợ | Trường Thịnh",
    titleEn: "Standees, display shelving and exhibition booths | Trường Thịnh",
    descriptionVi: "Standee, backdrop, kệ tủ trưng bày, kiosk, gian hàng hội chợ và quầy sampling cho điểm bán, sự kiện. Gia công, lắp đặt tại Vĩnh Long và miền Tây.",
    descriptionEn: "Standees, backdrops, display shelves, kiosks, fair booths and sampling counters for retail and events. Built and fitted in Vĩnh Long and the Mekong Delta.",
    introVi: "Vật phẩm trưng bày cho điểm bán và sự kiện gồm standee, backdrop, kệ, tủ, kiosk, gian hàng triển lãm và quầy sampling. Xưởng tự gia công khung, gỗ, mica nên làm được theo kích thước và nhận diện riêng.",
    introEn: "Display pieces for retail and events include standees, backdrops, shelving, cabinets, kiosks, exhibition booths and sampling counters. Our workshop builds the frames, timber and acrylic in house, so each piece follows your size and brand.",
  },
  {
    id: "printing-decals", slugVi: "in-an-decal", slugEn: "printing-decals", legacySlug: "print-decals",
    labelVi: "In ấn, decal & menu", labelEn: "Printing, decals & menus",
    railVi: "In ấn", railEn: "Printing",
    titleVi: "In ấn, in decal, in bạt, menu, hộp giấy, túi giấy | Trường Thịnh",
    titleEn: "Printing, decals and menus | Trường Thịnh",
    descriptionVi: "In danh thiếp, tờ rơi, catalogue, decal, bạt, canvas, menu và bao bì giấy cho quán, cửa hàng, công ty. Giao hàng, dán decal ở Vĩnh Long, miền Tây.",
    descriptionEn: "Printing of cards, flyers, catalogues, decals, banners, menus and packaging for cafes and offices. Delivered or fitted in Vĩnh Long and the Mekong Delta.",
    introVi: "Ấn phẩm văn phòng, decal dán kính, dán tường, in bạt, tranh canvas, menu và bao bì in cho quán và doanh nghiệp. In, cắt bế và lắp đặt decal tại công trình.",
    introEn: "Office print, window and wall decals, banners, canvas prints, menus and printed packaging for cafes and businesses. We print, die-cut and install decals on site.",
  },
  {
    id: "led-displays", slugVi: "man-hinh-bang-led", slugEn: "led-displays", legacySlug: "led-displays-lightboxes",
    labelVi: "LED neon, màn hình & bảng LED", labelEn: "LED neon, screens & LED signs",
    railVi: "Bảng LED", railEn: "LED signs",
    titleVi: "Màn hình LED, LED neon, bảng LED chạy chữ | Trường Thịnh",
    titleEn: "LED screens, LED neon and scrolling signs | Trường Thịnh",
    descriptionVi: "Màn hình LED, LED neon, bảng chạy chữ đơn sắc, full color và bảng vẫy cho showroom, quán, hội trường. Khảo sát, lắp đặt tại Vĩnh Long và miền Tây.",
    descriptionEn: "LED screens, LED neon, full-colour scrolling and projecting signs for showrooms, cafes and halls. Surveyed and fitted in Vĩnh Long and the Mekong Delta.",
    introVi: "Màn hình LED cho hội trường, showroom, sự kiện và mặt tiền, bảng LED chạy chữ đơn sắc, ba màu, full color, bảng hiệu viền LED, bảng vẫy LED và LED trang trí cho không gian.",
    introEn: "LED screens for halls, showrooms, events and building fronts, scrolling LED signs in single colour, three colours or full colour, LED-bordered sign boards, LED projecting signs and decorative LED for interiors.",
  },
  {
    id: "office-signs", slugVi: "bien-van-phong", slugEn: "office-signs", legacySlug: "office-signs-wayfinding",
    labelVi: "Biển văn phòng, bảng tên & kỷ niệm chương", labelEn: "Office signs, nameplates & awards",
    railVi: "Biển văn phòng", railEn: "Office signs",
    titleVi: "Biển công ty, biển chỉ dẫn, kỷ niệm chương | Trường Thịnh",
    titleEn: "Office signs, wayfinding signs and award plaques | Trường Thịnh",
    descriptionVi: "Biển công ty, số nhà, phòng ban, chỉ dẫn và kỷ niệm chương bằng inox, mica, gỗ cho văn phòng, nhà máy. Khắc, in UV tại xưởng, lắp ở Vĩnh Long, miền Tây.",
    descriptionEn: "Company, room and wayfinding signs and awards in metal, acrylic and timber for offices and factories. Supplied and fitted in Vĩnh Long and the Mekong Delta.",
    introVi: "Hệ biển cho văn phòng, nhà máy, khu công nghiệp và tòa nhà gồm biển số nhà, bảng tên công ty, biển phòng ban, biển chỉ dẫn, sơ đồ, bảng chức danh và kỷ niệm chương.",
    introEn: "Sign systems for offices, factories, industrial parks and buildings include house numbers, company nameplates, room signs, wayfinding, directories, desk nameplates and award plaques.",
  },
  {
    id: "mobile-retail", slugVi: "xe-ban-hang-luu-dong", slugEn: "mobile-retail", legacySlug: "mobile-retail",
    labelVi: "Xe bán hàng lưu động", labelEn: "Mobile retail carts",
    railVi: "Xe bán hàng", railEn: "Mobile carts",
    titleVi: "Xe bán hàng lưu động, xe cafe, xe đồ ăn | Trường Thịnh",
    titleEn: "Mobile retail, coffee and food carts | Trường Thịnh",
    descriptionVi: "Đóng xe bán cà phê, trà sữa, đồ ăn, xe đẩy và quầy bán hàng di động, quầy gấp gọn theo nhận diện thương hiệu, giao tại Vĩnh Long và miền Tây.",
    descriptionEn: "Coffee, milk tea and food carts, push carts, mobile and folding counters built to your brand, delivered in Vĩnh Long and the Mekong Delta.",
    introVi: "Xe bán hàng và quầy di động cho cà phê, trà sữa, đồ ăn, sampling và hội chợ, làm theo mẫu chuỗi nhượng quyền hoặc theo nhận diện riêng.",
    introEn: "Carts and mobile counters for coffee, milk tea, food, sampling and fairs, built to a franchise standard or to your own brand.",
  },
];

// Products removed by a merge: their old page 301s to the cluster page (taxonomy R4).
// Mobile counters merged into carts (owner 2026-11-14, Keyword Planner: "xe bán hàng lưu động" outranks "quầy bán hàng di động").
export const ADVERTISING_RETIRED_PRODUCTS = Object.freeze([
  Object.freeze({ cluster: "mobile-retail", slugVi: "quay-ban-hang-di-dong", slugEn: "mobile-counters" }),
]);

// A product's introduction doubles as the meta description (noi-dung-trang in the plan).
const PRODUCTS = [
  {
    id: "signage/aluminium-signs-facades", cluster: "signage", slugVi: "bang-hieu-alu-mat-dung", slugEn: "aluminium-signs-facades",
    labelVi: "Bảng hiệu alu & mặt dựng", labelEn: "Aluminium signs & facades",
    titleVi: "Làm bảng hiệu alu, mặt dựng alu | Trường Thịnh", titleEn: "Aluminium signs and facade cladding | Trường Thịnh",
    introVi: "Bảng hiệu alu, mặt dựng aluminium và pano tấm lớn cho cửa hàng, showroom, tòa nhà. Đo mặt tiền, dựng khung sắt, lắp tại Vĩnh Long và miền Tây.",
    introEn: "Aluminium signs, facade cladding and large outdoor panels for shops, showrooms and buildings. Steel framing and fitting in Vĩnh Long and the Mekong Delta.",
  },
  {
    id: "signage/raised-letters", cluster: "signage", slugVi: "chu-noi", slugEn: "raised-letters",
    labelVi: "Chữ nổi", labelEn: "Raised letters",
    titleVi: "Chữ nổi inox, mica, alu | Trường Thịnh", titleEn: "Stainless, acrylic and aluminium raised letters | Trường Thịnh",
    introVi: "Chữ nổi và logo bằng inox, mica, alu cho mặt tiền cửa hàng, văn phòng và tòa nhà. Gia công tại xưởng, lắp đặt ở Vĩnh Long và miền Tây.",
    introEn: "Raised letters and logos in stainless steel, acrylic and aluminium for shops, offices and buildings, built and fitted for Vĩnh Long and the Mekong Delta.",
  },
  {
    id: "signage/light-boxes", cluster: "signage", slugVi: "hop-den", slugEn: "light-boxes",
    labelVi: "Hộp đèn", labelEn: "Light boxes",
    titleVi: "Hộp đèn quảng cáo, tranh điện, hộp đèn mica | Trường Thịnh", titleEn: "Advertising light boxes and slim LED light boxes | Trường Thịnh",
    introVi: "Hộp đèn bạt hiflex, bạt 3M, LED siêu mỏng và tranh điện nắp hít, nắp bật cho cửa hàng, quầy. Sản xuất và lắp đặt tại Vĩnh Long, miền Tây.",
    introEn: "Light boxes in Hiflex, 3M fabric, slim LED and magnetic or snap-frame styles for shops and counters. Built and installed in Vĩnh Long and the Mekong Delta.",
  },
  {
    id: "signage/projecting-signs", cluster: "signage", slugVi: "bang-vay", slugEn: "projecting-signs",
    labelVi: "Biển vẫy, bảng vẫy", labelEn: "Projecting signs",
    titleVi: "Biển vẫy, bảng vẫy hộp đèn, mica hút nổi | Trường Thịnh", titleEn: "Projecting signs | Trường Thịnh",
    introVi: "Bảng vẫy mica hút nổi, inox, hiflex và bảng vẫy LED cho mặt tiền cửa hàng, dễ thấy từ hai phía đường. Sản xuất, lắp đặt tại Vĩnh Long và miền Tây.",
    introEn: "Projecting signs in vacuum-formed acrylic, stainless steel, Hiflex and LED for shop fronts, visible both ways. Installed in Vĩnh Long and the Mekong Delta.",
  },
  {
    id: "displays-booths/standees-backdrops-posm", cluster: "displays-booths", slugVi: "standee-posm", slugEn: "standees-backdrops-posm",
    labelVi: "Standee & POSM", labelEn: "Standees & POSM",
    titleVi: "Standee chữ X, standee cuộn, POSM | Trường Thịnh", titleEn: "Standees, backdrops and POSM | Trường Thịnh",
    introVi: "Standee khung sắt, chữ X, chân T, backdrop, vách trưng bày và bộ POSM theo chiến dịch cho điểm bán, sự kiện. Giao lắp tại Vĩnh Long, Cần Thơ, Đồng Tháp.",
    introEn: "Steel-frame, X-frame and T-base standees, backdrops, display walls and campaign POSM for retail and events. Installed in Vĩnh Long, Cần Thơ and Đồng Tháp.",
  },
  {
    id: "displays-booths/backdrops", cluster: "displays-booths", slugVi: "backdrop", slugEn: "backdrops",
    labelVi: "Backdrop", labelEn: "Backdrops",
    titleVi: "Backdrop sự kiện, hội nghị, khai trương | Trường Thịnh", titleEn: "Event, conference and opening backdrops | Trường Thịnh",
    introVi: "Backdrop sân khấu, check-in cho hội nghị, khai trương và tiệc cưới. Xưởng làm khung gỗ, vách ốp, chữ nổi, LED và lắp ở Vĩnh Long, miền Tây.",
    introEn: "Backdrops for stage, check-in, conferences, openings and weddings. Wood frames, panels, letters and LED built and fitted for Vĩnh Long and the Mekong Delta.",
  },
  {
    id: "displays-booths/display-shelves-cabinets", cluster: "displays-booths", slugVi: "ke-tu-trung-bay", slugEn: "display-shelves-cabinets",
    labelVi: "Kệ, tủ trưng bày", labelEn: "Display shelves & cabinets",
    titleVi: "Kệ trưng bày sản phẩm, tủ trưng bày | Trường Thịnh", titleEn: "Product display shelving and cabinets | Trường Thịnh",
    introVi: "Kệ, tủ và đảo trưng bày sản phẩm cho cửa hàng, siêu thị, showroom. Xưởng gia công khung, gỗ, mica theo kích thước, lắp tại Vĩnh Long và miền Tây.",
    introEn: "Display shelves, cabinets and islands built in frames, wood and acrylic for shops, supermarkets and showrooms, fitted in Vĩnh Long and the Mekong Delta.",
  },
  {
    id: "displays-booths/exhibition-booths", cluster: "displays-booths", slugVi: "gian-hang-trien-lam", slugEn: "exhibition-booths",
    labelVi: "Gian hàng hội chợ, triển lãm", labelEn: "Trade fair & exhibition booths",
    titleVi: "Thiết kế thi công gian hàng hội chợ, triển lãm | Trường Thịnh", titleEn: "Exhibition booth design and build | Trường Thịnh",
    introVi: "Gian hàng hội chợ, triển lãm cho sự kiện bằng khung, gỗ, in bạt. Thiết kế, thi công, lắp và tháo dỡ tại hội trường ở Vĩnh Long, Cần Thơ, Đồng Tháp.",
    introEn: "Exhibition booths for trade fairs and events, built from frames, timber and banners. Designed, installed and dismantled in Vĩnh Long, Cần Thơ and Đồng Tháp.",
  },
  {
    id: "displays-booths/retail-kiosks", cluster: "displays-booths", slugVi: "kiosk-ban-hang", slugEn: "retail-kiosks",
    labelVi: "Kiosk bán hàng", labelEn: "Retail kiosks",
    titleVi: "Kiosk bán hàng, kiosk trung tâm thương mại | Trường Thịnh", titleEn: "Retail and shopping-centre kiosks | Trường Thịnh",
    introVi: "Kiosk bán hàng, quảng bá thương hiệu bằng khung, gỗ, kính cho trung tâm thương mại, siêu thị, sự kiện. Làm tại xưởng, giao lắp ở Vĩnh Long và miền Tây.",
    introEn: "Retail and brand kiosks in frames, wood and glass for shopping centres, supermarkets and events. Built in house, fitted in Vĩnh Long and the Mekong Delta.",
  },
  {
    id: "displays-booths/sampling-booths-reception-counters", cluster: "displays-booths", slugVi: "booth-sampling-quay-le-tan", slugEn: "sampling-booths-reception-counters",
    labelVi: "Booth sampling & quầy lễ tân", labelEn: "Sampling booths & reception counters",
    titleVi: "Booth sampling, quầy lễ tân sự kiện | Trường Thịnh", titleEn: "Sampling booths and event reception counters | Trường Thịnh",
    introVi: "Booth sampling và quầy lễ tân khung sắt, gỗ, mica cho siêu thị, hội chợ, sự kiện. Gia công tại xưởng, giao lắp tại Vĩnh Long, Cần Thơ, Đồng Tháp.",
    introEn: "Sampling booths and reception counters built in steel, wood and acrylic for supermarkets, fairs and events. Installed in Vĩnh Long, Cần Thơ and Đồng Tháp.",
  },
  {
    id: "printing-decals/decals-banners-canvas", cluster: "printing-decals", slugVi: "decal-in-bat-tranh-canvas", slugEn: "decals-banners-canvas",
    labelVi: "Decal, in bạt & tranh canvas", labelEn: "Decals, banners & canvas",
    titleVi: "In decal dán kính, in bạt, tranh canvas | Trường Thịnh", titleEn: "Window decals, banner printing and canvas prints | Trường Thịnh",
    introVi: "Decal dán kính, tường, xe, tem cắt bế, in bạt hiflex và tranh canvas cho cửa hàng, quán cà phê, doanh nghiệp. Tự in cắt, dán tại Vĩnh Long và miền Tây.",
    introEn: "Decals, stickers, Hiflex banners and canvas prints for shops, cafes and businesses. Printed and cut in-house, fitted across Vĩnh Long and the Mekong Delta.",
  },
  {
    id: "printing-decals/office-printing", cluster: "printing-decals", slugVi: "in-an-van-phong", slugEn: "office-printing",
    labelVi: "In ấn văn phòng", labelEn: "Office printing",
    titleVi: "In catalogue, card visit, tờ rơi, thiệp cưới | Trường Thịnh", titleEn: "Business cards, flyers and catalogues | Trường Thịnh",
    introVi: "In danh thiếp, tờ rơi, brochure, catalogue, thiệp cưới, giấy chứng nhận và phong bì cho cửa hàng, doanh nghiệp. Nhận đơn tại Vĩnh Long và miền Tây.",
    introEn: "Business cards, flyers, brochures, catalogues, wedding cards, certificates and envelopes printed for shops and businesses in Vĩnh Long and the Mekong Delta.",
  },
  {
    id: "printing-decals/menus", cluster: "printing-decals", slugVi: "menu", slugEn: "menus",
    labelVi: "Menu", labelEn: "Menus",
    titleVi: "In menu, menu mica để bàn | Trường Thịnh", titleEn: "Menu printing and acrylic table menus | Trường Thịnh",
    introVi: "In menu bìa cứng, da, gỗ, menu nhựa chống nước, menu cuốn và menu mica in UV để bàn cho quán, cửa hàng tại Vĩnh Long và miền Tây.",
    introEn: "Menus in hard-cover, leather, timber, waterproof plastic, booklet and acrylic table styles for cafes and shops. Printed in Vĩnh Long and the Mekong Delta.",
  },
  {
    id: "printing-decals/packaging-cards-tickets", cluster: "printing-decals", slugVi: "bao-bi-hop-giay", slugEn: "packaging-cards-tickets",
    labelVi: "Bao bì, hộp giấy, ly giấy", labelEn: "Packaging, paper boxes & cups",
    titleVi: "In bao bì, hộp giấy, túi giấy, ly giấy | Trường Thịnh", titleEn: "Printed packaging, paper boxes, bags and cups | Trường Thịnh",
    introVi: "In hộp giấy, túi giấy, ly giấy, ly nhựa, thẻ và vé theo nhận diện riêng cho quán nước, tiệm bánh, cửa hàng đặc sản tại Vĩnh Long và miền Tây.",
    introEn: "Printed paper boxes, paper bags, paper and plastic cups, cards and tickets in your own branding, for drink shops and bakeries in the Mekong Delta.",
  },
  {
    id: "led-displays/decorative-led", cluster: "led-displays", slugVi: "led-neon-trang-tri", slugEn: "decorative-led",
    labelVi: "LED neon & LED trang trí", labelEn: "LED neon & decorative LED",
    titleVi: "LED neon, chữ neon, LED trang trí | Trường Thịnh", titleEn: "LED neon, neon signs and decorative LED | Trường Thịnh",
    introVi: "LED neon, chữ neon flex nền mica và bảng LED ruồi cho mặt tiền, quầy, vách quán, shop, showroom. Làm theo mẫu, lắp đặt tại Vĩnh Long, Cần Thơ, Đồng Tháp.",
    introEn: "LED neon, neon flex on acrylic and dot-LED signs for cafe, shop and showroom fronts and walls. Custom-built, fitted in Vĩnh Long, Cần Thơ and Đồng Tháp.",
  },
  {
    id: "led-displays/led-screens", cluster: "led-displays", slugVi: "man-hinh-led", slugEn: "led-screens",
    labelVi: "Màn hình LED", labelEn: "LED screens",
    titleVi: "Màn hình LED trong nhà, ngoài trời | Trường Thịnh", titleEn: "Indoor and outdoor LED screens | Trường Thịnh",
    introVi: "Màn hình LED trong nhà và khổ lớn ngoài trời cho hội trường, showroom, sự kiện. Khung thép, lắp đặt tại công trình ở Vĩnh Long, Cần Thơ, Đồng Tháp.",
    introEn: "LED screens for halls, showrooms, events and large outdoor fronts, on steel frames and installed on site in Vĩnh Long, Cần Thơ and Đồng Tháp.",
  },
  {
    id: "led-displays/scrolling-led-signs", cluster: "led-displays", slugVi: "bang-led-chay-chu", slugEn: "scrolling-led-signs",
    labelVi: "Bảng LED chạy chữ", labelEn: "Scrolling LED signs",
    titleVi: "Bảng LED chạy chữ đơn sắc, full color | Trường Thịnh", titleEn: "Single-colour and full-colour scrolling LED signs | Trường Thịnh",
    introVi: "Bảng LED chạy chữ ma trận đơn sắc, ba màu và full color cho cửa hàng, nhà thuốc, ngân hàng. Gia công và lắp đặt tại Vĩnh Long, Cần Thơ, Đồng Tháp.",
    introEn: "Scrolling matrix LED signs in single, three and full colour for shops, pharmacies and banks. Built to order, installed in Vĩnh Long, Cần Thơ and Đồng Tháp.",
  },
  {
    id: "led-displays/led-sign-boards", cluster: "led-displays", slugVi: "bang-hieu-led", slugEn: "led-sign-boards",
    labelVi: "Bảng hiệu LED", labelEn: "LED sign boards",
    titleVi: "Bảng hiệu LED, biển LED vẫy, LED ruồi | Trường Thịnh", titleEn: "LED sign boards and LED neon signs | Trường Thịnh",
    introVi: "Bảng hiệu viền LED dot, LED dây, LED ruồi, neon flex, gồm bảng vẫy, bảng đứng, bảng treo LED cho cửa hàng nhỏ. Lắp đặt tại Vĩnh Long, Cần Thơ, Đồng Tháp.",
    introEn: "LED sign boards with dot, strip, pixel LED or neon flex, plus projecting and standing signs for small shops. Installed in Vĩnh Long, Cần Thơ and Đồng Tháp.",
  },
  {
    id: "office-signs/house-numbers-company-nameplates", cluster: "office-signs", slugVi: "bien-so-nha-bang-ten-cong-ty", slugEn: "house-numbers-company-nameplates",
    labelVi: "Biển số nhà & bảng tên công ty", labelEn: "House numbers & company nameplates",
    titleVi: "Biển số nhà, bảng tên công ty | Trường Thịnh", titleEn: "House numbers and company nameplates | Trường Thịnh",
    introVi: "Biển số nhà và bảng tên công ty inox ăn mòn, dập nổi, mica, alu cho nhà ở, văn phòng, nhà máy. Xưởng in UV, khắc và lắp tại Vĩnh Long và miền Tây.",
    introEn: "House numbers and company nameplates in etched, embossed stainless steel, acrylic and aluminium, UV-printed and engraved for buildings in the Mekong Delta.",
  },
  {
    id: "office-signs/wayfinding-building-directories", cluster: "office-signs", slugVi: "bien-chi-dan-so-do-toa-nha", slugEn: "wayfinding-building-directories",
    labelVi: "Biển chỉ dẫn & sơ đồ tòa nhà", labelEn: "Wayfinding & building directories",
    titleVi: "Biển chỉ dẫn, sơ đồ tòa nhà, khu công nghiệp | Trường Thịnh", titleEn: "Wayfinding signs and building directories | Trường Thịnh",
    introVi: "Biển chỉ dẫn tầng, WC, tên đường và sơ đồ cho tòa nhà, nhà máy, khu đô thị bằng mica, alu, inox. Trường Thịnh in UV, khắc và lắp ở Vĩnh Long, miền Tây.",
    introEn: "Wayfinding, floor, washroom and street signs plus directories for buildings and factories. UV-printed or engraved in-house, installed in the Mekong Delta.",
  },
  {
    id: "office-signs/room-signs", cluster: "office-signs", slugVi: "bien-phong-ban", slugEn: "room-signs",
    labelVi: "Biển phòng ban", labelEn: "Room signs",
    titleVi: "Biển phòng ban, biển phòng họp | Trường Thịnh", titleEn: "Office room and meeting-room signs | Trường Thịnh",
    introVi: "Biển phòng ban, phòng làm việc, phòng họp và phòng giám đốc bằng mica, alu, inox đồng bộ cho văn phòng, tòa nhà. In UV, khắc tại Vĩnh Long và miền Tây.",
    introEn: "Room signs for offices, meeting and director rooms in acrylic, aluminium and stainless steel for whole buildings. Engraved in Vĩnh Long and the Mekong Delta.",
  },
  {
    id: "office-signs/desk-nameplates", cluster: "office-signs", slugVi: "bang-chuc-danh-de-ban", slugEn: "desk-nameplates",
    labelVi: "Bảng chức danh để bàn", labelEn: "Desk nameplates",
    titleVi: "Bảng chức danh để bàn | Trường Thịnh", titleEn: "Desk nameplates | Trường Thịnh",
    introVi: "Bảng chức danh để bàn bằng gỗ, đồng, mica và inox cho văn phòng, công ty và tòa nhà. Khắc hoặc in UV tại Vĩnh Long, Cần Thơ, Đồng Tháp.",
    introEn: "Desk nameplates in timber, brass, acrylic and stainless steel for offices, companies and buildings. Engraved or UV-printed in Vĩnh Long, Cần Thơ and Đồng Tháp.",
  },
  {
    id: "office-signs/awards-plaques", cluster: "office-signs", slugVi: "ky-niem-chuong", slugEn: "awards-plaques",
    labelVi: "Kỷ niệm chương", labelEn: "Awards & plaques",
    titleVi: "Kỷ niệm chương pha lê, gỗ, kim loại | Trường Thịnh", titleEn: "Crystal, timber and metal award plaques | Trường Thịnh",
    introVi: "Kỷ niệm chương pha lê, thủy tinh, gỗ và kim loại cho công ty, văn phòng, nhà máy. Xưởng in UV, khắc kèm hộp và đế, nhận đơn ở Vĩnh Long và miền Tây.",
    introEn: "Award plaques in crystal, glass, timber and metal for offices and factories. UV-printed or engraved with cases and bases, supplied in the Mekong Delta.",
  },
  {
    id: "mobile-retail/carts", cluster: "mobile-retail", slugVi: "xe-ban-hang", slugEn: "carts",
    labelVi: "Xe bán hàng lưu động", labelEn: "Mobile retail carts",
    titleVi: "Xe bán hàng lưu động, xe cà phê, xe đồ ăn | Trường Thịnh", titleEn: "Mobile retail, coffee and food carts | Trường Thịnh",
    introVi: "Xe bán hàng lưu động cho cà phê, trà sữa, đồ ăn và xe đẩy trưng bày. Đóng theo mẫu hoặc theo yêu cầu, giao tại Vĩnh Long và miền Tây.",
    introEn: "Mobile retail carts for coffee, milk tea, food and display push carts. Built from a model or to order and delivered in Vĩnh Long and the Mekong Delta.",
  },
];

/** What the repo holds: the taxonomy as long as the CMS has no record of its own. */
export const REPO_TAXONOMY = { clusters: CLUSTERS, products: PRODUCTS };

// A product added in the CMS has no title of its own.
const titled = (product) => ({ ...product, titleVi: product.titleVi ?? `${product.labelVi} | Trường Thịnh`, titleEn: product.titleEn ?? `${product.labelEn} | Trường Thịnh` });

// Live bindings: a module that builds a list of its own from them does so in a function, or after scripts/site/content-files.mjs has run.
/** @type {readonly import("../../cms/taxonomy.ts").Cluster[]} */
export let ADVERTISING_CLUSTERS;
/** @type {readonly import("../../cms/taxonomy.ts").Product[]} */
export let ADVERTISING_PRODUCTS;
/** Sets the taxonomy of this process or page. The Worker, which serves many requests at once, passes it along instead. */
export function setTaxonomy({ clusters, products }) {
  ADVERTISING_CLUSTERS = Object.freeze(clusters);
  ADVERTISING_PRODUCTS = Object.freeze(products.map(titled));
}
setTaxonomy(REPO_TAXONOMY);

/** The old links of a product that changed cluster, as [locale, path after /advertising-products/]; `was` lists the clusters it left. */
export const leftLinks = ({ was = [], slugVi, slugEn }, clusters) => was.map((id) => clusters.find((cluster) => cluster.id === id))
  .flatMap((cluster) => [["vi", `${cluster.slugVi}/${slugVi}`], ["en", `${cluster.slugEn}/${slugEn}`]]);
