# Debug Android thật qua USB

Máy đo chuẩn: **Galaxy A05s `SM-A057F`** (Android 15, viewport dọc 411x782, ngang 838x331 CSS px, DPR 2,625; đọc qua
adb 2026-12-13), nối adb qua PC owner. Số đo cũ ghi A04s `SM-A047F` là máy trước. Mọi số đo, PR, reply ghi đúng tên máy
đã đo. Emulation trên desktop không thay phép đo trên máy thật; Android đạt không chứng minh iPhone đạt.

## Kết nối

Điện thoại đã bật USB debugging và cho phép PC. `adb` là Platform-Tools cài bằng winget (`Google.PlatformTools`, có trong
PATH). Chọn serial trạng thái `device`; cổng 9223 là CDP, 8790 là preview local:

```powershell
adb devices -l
$s = '<serial>'
adb -s $s forward tcp:9223 localabstract:chrome_devtools_remote
adb -s $s reverse --no-rebind tcp:8790 tcp:8790
Invoke-RestMethod http://127.0.0.1:9223/json/version | Select-Object Browser
```

Trên phone mở `http://localhost:<cổng preview>/`. Script đo trong `tests/site/` nhận `DEVICE_CDP=http://127.0.0.1:9223`
(ví dụ `advertising-viewer-touch.e2e.mjs`, `video-delivery-measure.mjs`) và tự chạy cả màn hình dọc lẫn ngang, ghi hướng ở
mỗi dòng kết quả, xong trả lại cài đặt xoay cũ: [`device-orientation.mjs`](../../tests/site/device-orientation.mjs).
Rút cắm USB có thể mất mapping: đọc `forward --list`, `reverse --list`, chỉ tạo lại cái thiếu;
không dùng `--remove-all`, không nối Chrome desktop giả làm phone.

## Gỡ kết nối

```powershell
adb -s $s forward --remove tcp:9223
adb -s $s reverse --remove tcp:8790
```

Không khóa điện thoại (owner 2026-10-31): giữ `svc power stayon usb`, không gửi phím power, không tắt USB debugging.

## Chú thích thuật ngữ

- **ADB**: Android Debug Bridge, kết nối host với thiết bị Android.
- **CDP**: Chrome DevTools Protocol, giao thức đọc và điều khiển browser.
- **Port forwarding**: chuyển cổng giữa PC và điện thoại; không đổi route site.
