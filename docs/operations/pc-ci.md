# CI trên PC

Trang này mô tả đường CI khi repo website chuyển sang private trên gói GitHub Free: job chạy code của PR chạy trên PC owner, job cầm secret và deploy chạy trên runner của GitHub, việc gate và merge PR do tiến trình Windows `merge-gate` làm. Thiết kế đã review: [ops#63](https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/63#issuecomment-7466517791). Trang này giữ phần đã có trong repo; trạng thái từng bước nằm ở card.

## Hai giai đoạn theo `CI_RUNNER`

Biến repo `CI_RUNNER` chọn đường. Giá trị là JSON nhãn runner, đọc bằng `fromJSON(vars.CI_RUNNER || '"ubuntu-latest"')`.

| Biến | Job PR của `ci.yml` | Gate và merge | Deploy staging, admin | Card |
| --- | --- | --- | --- | --- |
| Rỗng (hiện nay) | `ubuntu-latest` | `owner-gate.yml`, `automerge.yml` | Job `deploy-demo`, `deploy-admin` của `ci.yml` sau khi `static-release` xanh trên `main` | `card-close.yml` |
| `["self-hosted","tt-pc"]` | Runner PC | `merge-gate` trên Windows | `deploy-demo.yml`, `deploy-admin.yml` tự chạy trên runner GitHub (mục [Deploy](#deploy)) | Thread tự đóng card tới khi card về repo website |

Job PR của `ci.yml` là `select`, `suite`, `red-before`, `evidence`, `lint-types`, `static-release`. Job `qa-docs` của `docs.yml` theo cùng biến, vì `merge-gate` và `install-tasks.ps1` cần nó xanh; job này đọc `OPS_TOKEN_READ` (mục [Secret](#secret)), nên token chỉ đọc đó có mặt trên PC. `Automerge`, `Owner gate`, `Card close` và hai job deploy cũ của `ci.yml` có điều kiện `vars.CI_RUNNER == ''`, nên chỉ chạy ở giai đoạn đầu. Hai đường cùng có trong repo là ngoại lệ có hạn với rule "gộp xong xóa đường cũ": cần để chuyển trong một phiên và quay lại bằng một biến. Bước 9 của thiết kế xóa đường cũ.

Quay lại đường cũ: `gh variable delete CI_RUNNER`. Đặt `CI_RUNNER` bằng `"ubuntu-latest"` thì job PR chạy trên GitHub mà `merge-gate` vẫn merge; cách này tốn khoảng 250 tới 400 phút mỗi ngày, chỉ dùng vài giờ.

Lần dựng nội dung CMS (`ci.yml` dispatch với `content: true`) luôn chỉ chạy job `content-deploy` trên runner GitHub, gọi `deploy-demo.yml` với `content: true`, `target: staging`, bất kể biến. Các job PR bỏ qua (`inputs.content != true`).

## Deploy

**Staging** (`deploy-demo.yml`, khi `CI_RUNNER` có giá trị):

- `push` lên `main` chạm một file trong `on.push.paths`. Danh sách này là định nghĩa duy nhất; `scripts/ci/deploy-paths.mjs` đọc nó, `tests/tooling/deploy-paths.test.mjs` kiểm nó phủ closure import của các điểm vào build site (`scripts/ci/import-closure.mjs`).
- Không gồm `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `patches/**`, và hai file kiểm `tests/site/site.e2e.cjs`, `tests/site/harness.mjs` mà `qa:static` nạp: chúng không đổi byte nào được deploy. Lượt mỗi tuần (Chủ nhật 21:00 UTC) hoặc lần merge site kế tiếp đưa chúng lên.
- `workflow_dispatch`: `gh workflow run deploy-demo.yml` khi cần lên staging ngay.
- **Chế độ gộp**: biến repo `STAGING_DEPLOY` bằng `batched` thì lượt `push` bỏ qua; lượt mỗi 6 giờ đọc commit trong `build-info.json` của staging (`scripts/ci/staging-commit.sh`), so với `main` bằng `git diff --name-only` trên danh sách `paths`, không có file site đổi thì thoát. Bật: `gh variable set STAGING_DEPLOY --body batched`. Tắt: `gh variable delete STAGING_DEPLOY`.
- Concurrency đặt ở mức job, nên một lượt có job deploy bị bỏ qua không vào hàng và không hủy lượt deploy đang chờ.
- Trigger riêng của hai workflow deploy chỉ deploy từ `main` (`github.ref`): repo private trên Free không có luật nhánh của environment, nên `gh workflow run --ref <branch>` không được đưa code của branch lên.

**Admin** (`deploy-admin.yml`, khi `CI_RUNNER` có giá trị): chạy mỗi đêm 20:00 UTC (03:00 giờ Việt Nam) và khi dispatch, không còn theo `push`.

- Luật dispatch: PR đổi `src/worker/**`, `src/admin/**`, `src/db/**`, `src/cms/**`, `scripts/cms/**` hoặc `wrangler.toml` mà owner cần dùng ngay thì sau merge, thread chạy `gh workflow run deploy-admin.yml`. Merge vào `main` vốn là đồng ý deploy ([phát hành tĩnh R11](../specs/static-release.md#r11-phát-hành-demo-cloudflare)).
- Không gấp thì chờ lượt đêm.

**Release** (`release.yml`): job `check-main` đọc lượt `static-release` mới nhất của commit (bỏ lượt `skipped` của lần dựng nội dung). Không phải `success` thì đỏ: chờ PC chạy xong rồi chạy lại. Rollback (`rollback.yml`) không đổi.

## Secret

Repo private trên Free bỏ qua environment secret, nên job đọc secret mức repo. Luật, kiểm bằng `secretWorkflowErrors` trong `scripts/docs/agents-rules.mjs` (qa:docs, mọi workflow mỗi lần chạy):

- Workflow có trigger `pull_request` hoặc `pull_request_target` (đọc từ khóa của khối `on:`) không có `secrets.<TÊN>` nào. Ngoại lệ có hạn: `docs.yml` đọc `OPS_TOKEN_READ` tới khi card về repo website.
- Trong các workflow đó, chỉ `ci.yml` được `secrets: inherit` (job `content-deploy` và hai job deploy cũ). Workflow không có trigger PR, như `release.yml`, không bị luật này.
- Vì vậy `cms-cron` và `nightly-card` dời từ `ci.yml` sang `nightly-report.yml`, chỉ chạy theo lịch 23:00 UTC (06:00 giờ Việt Nam). `nightly-card` đọc lượt `ci.yml` sự kiện `schedule` mới nhất: không có lượt trong 24 giờ hoặc lượt chưa xong thì đỏ ("PC tắt?"); xanh khi lượt đó `success` và `cms-cron` xanh.

Luật chỉ chặn sai sót: người sửa được workflow vẫn chạy được bản workflow của branch bằng `gh workflow run --ref`.

## merge-gate

`scripts/ci/merge-gate.mjs` chỉ import module `node:` và file tương đối, để bản sao ghim không cần `node_modules`. Mỗi lượt (một phút một lần):

1. Thoát khi repo không private, `CI_RUNNER` rỗng, hoặc có file `E:\tt-ci\gate\stopped`.
2. Kiểm chuỗi cha thứ nhất của `main` từ HEAD lùi về `lastVerified` trong `merged.json`. Commit sai thì tạo `stopped`, ghi log, không merge; agent điều tra rồi xóa file. Hàm kiểm `mainChainErrors` nằm ở `scripts/ci/main-chain.mjs` (bước 1); trước khi nó vào `main`, `merge-gate` dùng `mainChainErrorsPendingStep1`, luôn báo lỗi, nên lượt thật không bao giờ merge khi chưa có bước kiểm này.
3. Vòng đầu sau 07:00 giờ Việt Nam mỗi ngày: đọc mức dùng Actions của tài khoản và cập nhật issue ngân sách (mục [Ngân sách](#ngân-sách)).
4. Đọc PR mở có base `main` với `If-None-Match` (ETag trong `etag.json`); phản hồi 304 dùng danh sách đã lưu. Lỗi API của một PR (merge bị từ chối 405, head đổi 409) chỉ ghi log; PR khác và trạng thái vẫn tiếp tục.
5. Gate: khóa `<pr>:<base>:<head>` chưa có trong `gated.json` thì liệt kê file (tối đa 3.000), gọi `gate()` của `scripts/ci/owner-gate.mjs` (cùng luật `OWNER_REVIEW` với `owner-gate.yml`): gắn `hold`, `type:task`; ghi `gated.json`; ghi status `owner-gate` chỉ để hiển thị. PR đổi base có khóa mới nên được gate lại.
6. Merge: khóa có trong `gated.json` từ lượt trước, `static-release` và `qa-docs` (lượt mới nhất do app GitHub Actions tạo, đọc lại mỗi lượt với ETag) xanh, PR không draft, không `hold`, không từ fork. Đọc lại PR ngay trước khi merge; head hoặc base đổi thì không merge. Merge với `sha` cố định và `merge_method: merge`, ghi `merged.json`, xóa branch.

Cờ:

- `--dry-run`: bỏ bước 1, gate trong bộ nhớ, không ghi file, label hay status; in "would gate", "would merge".
- `--self-test`: chỉ nạp module rồi thoát 0.

Biến môi trường: `GH_TOKEN` (token `tt-pc-gate`), `TT_CI_DIR` (mặc định `E:\tt-ci`), `GITHUB_REPOSITORY`, `TT_CI_PIN` (commit đã ghim; mỗi giờ ghi cảnh báo khi file trong closure ghim đổi trên `main`).

## Ngân sách

Quota 2.000 phút Linux mỗi tháng là của cả tài khoản. Hàm trong `scripts/ci/budget.mjs`:

- `actionsMinutes`: cộng `quantity` của mục `product` Actions, đơn vị phút, quy về phút Linux (SKU Windows nhân 2, macOS nhân 10), theo tên repo.
- `forecast`: đã dùng chia ngày hiện tại nhân số ngày trong tháng, theo từng repo và tổng.
- Tháng chuyển (repo sang private, PrintWork lên PC) không có công thức riêng: thiết kế có dự báo từng phần theo mốc, nhưng hook HK7 (`ponytail-review`) đánh giá phần đó là code cho một tháng duy nhất và chặn push. Tháng đó dự báo theo tốc độ cũ nên có thể đỏ giả; chế độ gộp deploy staging vốn đã bật trong khoảng đó, nên báo đỏ không đổi việc phải làm. Đọc bảng theo repo trong issue để biết phần nào tăng.
- Từ ngày 3, dự báo trên 1.700 là đỏ. `merge-gate` ghi issue "Ngân sách Actions <YYYY-MM>" (label `type:task`), đỏ thì thêm `priority:P1`, `needs:owner`.

`card-report` (mỗi đêm) in thêm ba dòng: dung lượng artifact chưa hết hạn so với 500 MB (đỏ trên 400 MB), run đỏ trên `main` trong 24 giờ (một deploy staging đỏ mà merge sau không chạm site thì staging đứng lại, điều phối chạy `gh run rerun <id>`), và dòng dự báo của issue ngân sách, cảnh báo khi issue cũ hơn 48 giờ.

Artifact: `evidence-shots` và `qa-failure-*` giữ 3 ngày, `suite-timing-*` giữ 7 ngày; bước upload có `continue-on-error: true`, nên kho artifact đầy không làm đỏ job.

## Runner trên PC

Script trong `scripts/tooling/pc-ci/`. Task Windows chỉ chạy bản ghim ở `E:\tt-ci\bin\<sha>\`, nên push vào `main` không đổi được code đang cầm token. Thư mục `E:\tt-ci\`: `bin\`, `gate\`, `logs\`, `runtime\` (runner và trình duyệt, user CI chỉ đọc), `slot<n>\` (của user `tt-ci-<n>`), `config.json` (`slots`), cờ `pause`.

Cần cài PowerShell 7 cho mọi tài khoản và thêm thư mục chứa `pwsh.exe` vào `PATH` hệ thống. Kiểm tra cả quyền chạy `pwsh.exe` của `tt-ci-<n>` trước khi thử slot. Bản cài riêng cho owner có thể khiến bước kiểm tra cô lập không khởi động được.

Job chạy thẳng trên Windows, không qua WSL: máy owner không bật được hypervisor nên không có WSL2 (ops#80). Mỗi slot chạy job bằng một user Windows riêng, xem mục [Cô lập](#cô-lập).

| Script | Việc |
| --- | --- |
| `install-tasks.ps1 -Commit <sha> [-NoTasks]` | Kiểm commit: nằm trên `origin/main`, là merge commit của PR đã merge, head có `static-release` và `qa-docs` xanh, mô tả có dòng `Review: pass`. Ghim `scripts/tooling/pc-ci` và closure của `merge-gate.mjs` (`import-closure.mjs --no-packages`), chạy `--self-test`, giữ ba bản gần nhất. Đăng ký task "TT CI merge gate", "TT CI slot <n>" (lúc đăng nhập, chạy lại sau 1 phút, quyền cao nhất để dừng tiến trình của user CI) và "TT CI runtime" (Chủ nhật 03:00). Chạy trong PowerShell quyền admin |
| `new-ci-user.ps1 [-Slots <n>]` | Owner chạy một lần, quyền admin: tạo user chuẩn `tt-ci-1` tới `tt-ci-<n>` trong nhóm `tt-ci`, ẩn khỏi màn hình đăng nhập, mật khẩu ngẫu nhiên không hiện ra, lưu thành file DPAPI của owner `tt-ci-<n>.dpapi`. Chặn nhóm `tt-ci` trên mọi ổ cứng trừ ổ hệ thống; mở `runtime\` (đọc) và `slot<n>\` (sửa, chỉ user của slot đó) |
| `build-runtime.ps1` | Tải `actions/runner` bản Windows (kiểm SHA-256 trong release notes) và Chromium, WebKit đúng phiên bản Playwright trong lockfile của `origin/main` vào `runtime\`, đổi chỗ bản cũ, ghi `runtime.json` |
| `check-isolation.ps1` | Chạy bằng user CI trước mỗi job: không được liệt kê hay ghi thư mục nào trong `-Denied`, phải ghi được slot của mình; vi phạm thì thoát 1 và slot không đăng ký runner |
| `runner-slot.ps1 -Slot 1 -CurrentUser` | Chạy thủ công, không nâng quyền, cho job `test-runner` của `pc-ci-local-probe.yml` (push thử hoặc chạy thủ công) trên đúng nhánh và HEAD của repo website private. Nhãn `tt-local-<SHA>-<run_id>-<run_attempt>` riêng cho từng lần chạy. Dùng `gh` đọc hàng đợi và kết quả, `tt-pc-runner` đăng ký JIT. Job có quyền của tài khoản đang đăng nhập, kể cả quyền đọc tệp cá nhân. Không có cách ly tài khoản. Thêm `-CheckOnly` để chỉ thử khởi động, không gọi GitHub. |
| `runner-slot.ps1 -Slot <n> -CheckOnly` | Thử cục bộ bằng tài khoản CI trong thư mục con mới của slot. Kiểm tra cô lập, quyền chỉ đọc của runtime và chạy `Runner.Listener.exe --version`. Không dừng tiến trình, không dọn slot, không dùng token GitHub hay đăng ký runner. Chỉ dọn thư mục thử vừa tạo sau khi kiểm tra. |
| `runner-slot.ps1 -Slot <n>` | Vòng của một slot: cờ `pause`; dọn slot (dừng mọi tiến trình của `tt-ci-<n>`, xóa `slot<n>\`, chép runner mới từ `runtime\`, ghi `.env` và `.path` của runner); chạy `check-isolation.ps1` bằng `tt-ci-<n>`; repo phải private; chọn repo bằng `pick-repo.mjs`; xin cấu hình JIT bằng `tt-pc-runner`; chạy `run.cmd` bằng `tt-ci-<n>`. Rảnh 10 phút thì `DELETE` runner trước, chỉ dừng khi GitHub trả 204 |
| `pick-repo.mjs` | Repo có job chờ cũ nhất khớp nhãn runner của repo đó (website `self-hosted`, `tt-pc`; PrintWork thêm `printwork`) |
| `merge-gate.ps1 [-DryRun] [-Once]` | Mỗi 60 giây chạy `merge-gate.mjs` của bản ghim, token trong env của tiến trình con; mutex chặn hai vòng chạy chồng |
| `store-token.ps1 -Name <tên>`, `check-token.ps1` | Lưu và kiểm token |

Token là file DPAPI `$HOME\.truongthinh\tt-pc-runner.dpapi`, `tt-pc-gate.dpapi`, cùng định dạng với lệnh owner dùng: `Read-Host -AsSecureString | ConvertFrom-SecureString | Set-Content`. `Read-PcToken` (`pc-ci.psm1`) đọc lại bằng `ConvertTo-SecureString`, giải mã chỉ trong tiến trình; token không vào job, slot chỉ đưa cho job cấu hình JIT dùng một lần. `pnpm token:roll tt-pc-runner` (hoặc `tt-pc-gate`) cũng ghi qua `store-token.ps1`.

| Token | Quyền | Dùng ở |
| --- | --- | --- |
| `tt-pc-runner` | Administration: Read and write; repo `TruongThinhWebsite` và `PrintWork` | `runner-slot.ps1`: cấu hình JIT, xóa runner offline, đọc `private` |
| `tt-pc-gate` | Contents, Pull requests, Issues, Commit statuses: RW; Checks, Actions, Variables: R; tài khoản "Plan: read" | `merge-gate`, `install-tasks.ps1` |

Bump Playwright mà trình duyệt trong `runtime\` lệch phiên bản thì job đỏ, vì `install-browsers.sh` không cài khi có `TT_CI_BROWSERS_READONLY=1`: chạy lại `build-runtime.ps1`. Bản đồ script đầy đủ nằm ở bảng trên, không chép sang [scripts map](agent-rule-scripts.md) vì file đó đã chạm giới hạn byte.

## Cô lập

Không có WSL nên code của PR chạy thẳng trên Windows. Các lớp chặn:

- Mỗi slot một user chuẩn `tt-ci-<n>`, không thuộc Administrators. Hồ sơ của owner (`C:\Users\<owner>`) mặc định chỉ owner, SYSTEM và Administrators đọc được.
- Ổ `E:\` mặc định cho Authenticated Users quyền Modify, tức user nào cũng đọc được repo, bản backup và `E:\tt-ci\bin`. `new-ci-user.ps1` đặt deny cho nhóm `tt-ci` ở gốc mọi ổ cứng trừ ổ hệ thống; quyền cấp riêng cho `runtime\` và `slot<n>\` thắng deny kế thừa.
- `.env` của runner trỏ `HOME`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA`, `TEMP` vào `slot<n>\home`, nên cache và file tạm của job bị xóa ở lượt sau. `GIT_CEILING_DIRECTORIES` dừng Git ở slot. `.path` đặt Git Bash lên đầu; `suites.mjs` gọi Git Bash theo đường dẫn, vì `bash` trần có thể là trình khởi chạy WSL.
- `check-isolation.ps1` chạy bằng user CI trước mỗi job; lỗi thì không đăng ký runner.

Rủi ro còn lại, owner chọn chấp nhận ngày 2026-12-10 thay vì tách repo hay mở public:

- Job đọc được phần ổ hệ thống mà mọi user đọc được (`C:\ProgramData`, `C:\Users\Public`, thư mục cài đặt) và tạo được thư mục ở gốc `C:\`.
- Job dùng mạng như máy owner và thấy được dịch vụ đang nghe trên máy.
- Lỗ hổng leo quyền của Windows biến user chuẩn thành admin; WSL2 có thêm lớp máy ảo, chạy thẳng thì không.
- Dependabot PR chạy script cài đặt của gói bên thứ ba trên máy này.

## Còn mở

- Riêng chế độ tài khoản tách biệt, trước khi đăng ký runner (bước 7), chạy `new-ci-user.ps1` với quyền quản trị, `build-runtime.ps1` và `runner-slot.ps1 -Slot 1 -CheckOnly` (bước 6). Kết quả thử cục bộ không xác nhận GitHub đã giao job.
- Test chưa chạy hết được trên Windows: bộ `fast` có lỗi đường dẫn (`URL.pathname` ra `/E:/...`) và `spawnSync` gọi `pnpm`, `sh` không qua shell. Phải sửa trước khi đặt `CI_RUNNER`.
- PrintWork (bước 8b) cần Docker, mà Docker trên Windows cũng cần hypervisor.
- Review PR script PC để lại cho bước 6 và 7:
  - `actions/runner` chỉ kiểm hash do chính máy chủ đó công bố, chưa ghim phiên bản;
  - cấu hình JIT nằm trên dòng lệnh `run.cmd`, tiến trình của user CI và admin đọc được; nó chỉ đăng ký một runner cho một job;
  - `install-tasks.ps1` khớp check theo tên và app GitHub Actions, chưa theo đường dẫn workflow.
- `ci-deploy` ghi cả secret mức repo: workflow nào cũng đọc được, kể cả của branch (rủi ro kẻ A của thiết kế; đóng hẳn bằng gói Pro).
- `mainChainErrors` của bước 1 chưa vào `main`: thay `mainChainErrorsPendingStep1` bằng import khi PR bước 1 merge, và khớp chữ ký `lookup`.
- HK16 (chặn Edit, Write workflow vi phạm luật secret) cần sửa `pre-tool-guard.mjs`, file của PR bước 1; làm sau khi PR đó merge. Tới lúc đó qa:docs bắt lỗi lúc commit, push và trên CI.

## Chú thích thuật ngữ

- **Runner PC**: máy owner đăng ký làm self-hosted runner của GitHub Actions; mỗi slot chạy job bằng một user Windows riêng.
- **User CI**: user Windows chuẩn `tt-ci-<n>`, chỉ dùng để chạy job của slot `n`.
- **Deny kế thừa**: quyền chặn đặt ở thư mục cha và áp xuống mọi file con; quyền cấp riêng ở thư mục con thắng nó.
- **Hypervisor**: lớp ảo hóa phần cứng mà WSL2 và Docker cần.
- **Giai đoạn đầu**: khoảng thời gian cả đường cũ và đường mới cùng có trong repo; biến `CI_RUNNER` chọn đường.
- **`merge-gate`**: tiến trình Windows gắn `hold`, ghi `gated.json` và merge PR đủ điều kiện.
- **Closure import**: tập file một file nạp theo chuỗi `import` tĩnh.
- **ETag**: mã phiên bản phản hồi của API; gửi lại trong `If-None-Match` thì nhận 304 khi không đổi.
- **Chế độ gộp**: deploy staging theo lịch 6 giờ thay vì mỗi lần merge, để tiết kiệm phút.
- **Phút hosted**: phút chạy trên runner của GitHub, tính vào quota 2.000 mỗi tháng của tài khoản.
