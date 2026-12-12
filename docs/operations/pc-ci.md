# CI trên PC

Trang này mô tả đường CI khi repo website chuyển sang private trên gói GitHub Free: job chạy code của PR chạy trên PC owner, job cầm secret và deploy chạy trên runner của GitHub, việc gate và merge PR do tiến trình Windows `merge-gate` làm. Thiết kế đã review: [ops#63, nay #1351](https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/1351#issuecomment-7647327602). Trang này giữ phần đã có trong repo; trạng thái từng bước nằm ở card.

## Hai giai đoạn theo `CI_RUNNER`

Biến repo `CI_RUNNER` chọn đường: rỗng là đường cũ, có giá trị (bất kỳ, ví dụ `pc`) là đường PC. Ở đường PC, job của `ci.yml` và `docs.yml` hỏi nhãn riêng `tt-pc-<run_id>-<run_attempt>` khi lượt chạy do tài khoản owner tạo (`github.actor` và `github.triggering_actor` là owner) và, với PR, PR do owner mở; lượt khác (Dependabot) vẫn chạy trên `ubuntu-latest`. Chỉ vòng phục vụ trên PC ([Runner trên PC](#runner-trên-pc)) trả lời nhãn đó.

| Biến | Job PR của `ci.yml` | Gate và merge | Deploy staging, admin | Card |
| --- | --- | --- | --- | --- |
| Rỗng | `ubuntu-latest` | `owner-gate.yml`, `automerge.yml` | Job `deploy-demo`, `deploy-admin` của `ci.yml` sau khi `static-release` xanh trên `main` | `card-close.yml` |
| Có giá trị (hiện nay, từ 2026-12-12) | Runner PC (lượt do owner tạo), `ubuntu-latest` (Dependabot) | `merge-gate` trên Windows | `deploy-demo.yml`, `deploy-admin.yml` tự chạy trên runner PC (mục [Deploy](#deploy)) | Thread tự đóng card tới khi card về repo website |

Job PR của `ci.yml` là `select`, `suite`, `red-before`, `evidence`, `lint-types`, `static-release`. Job `qa-docs` của `docs.yml` theo cùng biến, vì `merge-gate` và `install-tasks.ps1` cần nó xanh; job này không đọc secret nào (mục [Secret](#secret)). `Automerge`, `Owner gate`, `Card close` và hai job deploy cũ của `ci.yml` có điều kiện `vars.CI_RUNNER == ''`, nên chỉ chạy ở giai đoạn đầu. Hai đường cùng có trong repo là ngoại lệ có hạn với rule "gộp xong xóa đường cũ": cần để chuyển trong một phiên và quay lại bằng một biến. Bước 9 của thiết kế xóa đường cũ.

Quay lại đường cũ: `gh variable delete CI_RUNNER`.

Lần dựng nội dung CMS (`ci.yml` dispatch với `content: true`) luôn chỉ chạy job `content-deploy`, trên runner PC khi tài khoản owner chạy nó trên `main`, không thì trên runner GitHub; job gọi `deploy-demo.yml` với `content: true`, `target: staging`, bất kể biến. Các job PR bỏ qua (`inputs.content != true`).

## Deploy

**Staging** (`deploy-demo.yml`, khi `CI_RUNNER` có giá trị):

- `push` lên `main` chạm một file trong `on.push.paths`. Danh sách này là định nghĩa duy nhất; `scripts/ci/deploy-paths.mjs` đọc nó, `tests/tooling/deploy-paths.test.mjs` kiểm nó phủ closure import của các điểm vào build site (`scripts/ci/import-closure.mjs`).
- Không gồm `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `patches/**`, và hai file kiểm `tests/site/site.e2e.cjs`, `tests/site/harness.mjs` mà `qa:static` nạp: chúng không đổi byte nào được deploy. Lượt mỗi tuần (Chủ nhật 21:00 UTC) hoặc lần merge site kế tiếp đưa chúng lên.
- `workflow_dispatch`: `gh workflow run deploy-demo.yml` khi cần lên staging ngay.
- **Chế độ gộp**: biến repo `STAGING_DEPLOY` bằng `batched` thì lượt `push` bỏ qua; lượt mỗi 6 giờ đọc commit trong `build-info.json` của staging (`scripts/ci/staging-commit.sh`), so với `main` bằng `git diff --name-only` trên danh sách `paths`, không có file site đổi thì thoát. Bật: `gh variable set STAGING_DEPLOY --body batched`. Tắt: `gh variable delete STAGING_DEPLOY`.
- Concurrency đặt ở mức job, nên một lượt có job deploy bị bỏ qua không vào hàng và không hủy lượt deploy đang chờ.
- Trigger riêng của hai workflow deploy chỉ deploy từ `main` (`github.ref`): repo private trên Free không có luật nhánh của environment, nên `gh workflow run --ref <branch>` không được đưa code của branch lên.

**Admin** (`deploy-admin.yml`, khi `CI_RUNNER` có giá trị): chạy mỗi đêm 20:00 UTC (03:00 giờ Việt Nam) và khi dispatch, không còn theo `push`.

- Luật dispatch: PR đổi `src/worker/**`, `src/admin/**`, `src/db/**`, `src/cms/**`, `scripts/cms/**` hoặc `wrangler.toml` mà owner cần dùng ngay thì sau merge, thread chạy `gh workflow run deploy-admin.yml`. Merge vào `main` vốn là đồng ý deploy ([phát hành tĩnh R11](../designs/shared/static-release.md#r11-phát-hành-demo-cloudflare)).
- Không gấp thì chờ lượt đêm.

**Release** (`release.yml`): job `check-main` đọc lượt `static-release` mới nhất của commit (bỏ lượt `skipped` của lần dựng nội dung). Không phải `success` thì đỏ: chờ PC chạy xong rồi chạy lại. Rollback (`rollback.yml`) không đổi.

## Secret

Repo private trên Free bỏ qua environment secret, nên job đọc secret mức repo. Luật, kiểm bằng `secretWorkflowErrors` trong `scripts/docs/agents-rules.mjs` (qa:docs, mọi workflow mỗi lần chạy):

- Workflow có trigger `pull_request` hoặc `pull_request_target` (đọc từ khóa của khối `on:`) không có `secrets.<TÊN>` nào. Card đã về repo website (2026-12-12) nên không còn ngoại lệ.
- Trong các workflow đó, chỉ `ci.yml` được `secrets: inherit` (job `content-deploy` và hai job deploy cũ). Workflow không có trigger PR, như `release.yml`, không bị luật này.
- Vì vậy `cms-cron` và `nightly-card` dời từ `ci.yml` sang `nightly-report.yml`, chỉ chạy theo lịch 23:00 UTC (06:00 giờ Việt Nam). `nightly-card` đọc lượt `ci.yml` sự kiện `schedule` mới nhất: không có lượt trong 24 giờ hoặc lượt chưa xong thì đỏ ("PC tắt?"); xanh khi lượt đó `success` và `cms-cron` xanh.

Luật chỉ chặn sai sót: người sửa được workflow vẫn chạy được bản workflow của branch bằng `gh workflow run --ref`.

## merge-gate

`scripts/ci/merge-gate.mjs` chỉ import module `node:` và file tương đối, để bản sao ghim không cần `node_modules`. Mỗi lượt (một phút một lần):

1. Thoát khi repo private mà `CI_RUNNER` rỗng, hoặc có file `E:\tt-ci\gate\stopped`. Repo public thì vẫn chạy cạnh Automerge: Automerge gộp bằng `GITHUB_TOKEN`, mà GitHub từ chối gộp PR sửa `.github/workflows/` (403, token không có quyền `workflows`); `tt-pc-gate` gộp được (đã gộp #1384 sửa `ci.yml`). PR cả hai cùng thử gộp chỉ gộp một lần, lần kia bị từ chối và ghi log.
2. Kiểm chuỗi cha thứ nhất của `main` từ HEAD lùi về `lastVerified` trong `merged.json`. Commit sai thì tạo `stopped`, ghi log, không merge; agent điều tra rồi xóa file. Hàm kiểm là `mainChainErrors` của `scripts/ci/main-chain.mjs` (bước 1, cùng hàm với lượt kiểm đêm của `sweep-cards.mjs`): commit hợp lệ là commit `merge-gate` đã merge hoặc merge commit của PR vào `main` có head xanh `static-release` và `qa-docs`.
3. Vòng đầu sau 07:00 giờ Việt Nam mỗi ngày: đọc mức dùng Actions của tài khoản và cập nhật issue ngân sách (mục [Ngân sách](#ngân-sách)).
4. Đọc PR mở có base `main` với `If-None-Match` (ETag trong `etag.json`); phản hồi 304 dùng danh sách đã lưu. Lỗi API của một PR (merge bị từ chối 405, head đổi 409) chỉ ghi log; PR khác và trạng thái vẫn tiếp tục.
5. Gate: khóa `<pr>:<base>:<head>` chưa có trong `gated.json` thì gọi `gate()` của `scripts/ci/owner-gate.mjs` (cùng luật với `owner-gate.yml`): gắn `type:task`, không bao giờ gắn `hold` (owner 2026-12-13); ghi `gated.json`; ghi status `owner-gate` chỉ để hiển thị. PR đổi base có khóa mới nên được gate lại.
6. Merge: khóa có trong `gated.json` từ lượt trước, `static-release` và `qa-docs` (lượt mới nhất do app GitHub Actions tạo, đọc lại mỗi lượt với ETag) xanh, PR không draft, không `hold`, không từ fork. Đọc lại PR ngay trước khi merge; head hoặc base đổi thì không merge. Merge với `sha` cố định và `merge_method: merge`, ghi `merged.json`, xóa branch.

Cờ:

- `--dry-run`: bỏ bước 1, gate trong bộ nhớ, không ghi file, label hay status; in "would gate", "would merge".
- `--self-test`: chỉ nạp module rồi thoát 0.

Biến môi trường: `GH_TOKEN` (token `tt-pc-gate`), `TT_CI_DIR` (mặc định `E:\tt-ci`), `GITHUB_REPOSITORY`, `TT_CI_PIN` (commit đã ghim; mỗi giờ ghi cảnh báo khi file trong closure ghim đổi trên `main`).

## Ngân sách

Quota 2.000 phút Linux mỗi tháng là của cả tài khoản. Hàm trong `scripts/ci/budget.mjs`:

- `actionsMinutes`: cộng `quantity` của mục `product` Actions, đơn vị phút, quy về phút Linux (SKU Windows nhân 2, macOS nhân 10), theo tên repo.
- `forecast`: đã dùng chia ngày hiện tại nhân số ngày trong tháng, theo từng repo và tổng.
- Tháng chuyển (repo sang private, PrintWork lên PC) không có công thức riêng: thiết kế có dự báo từng phần theo mốc, nhưng lượt review lúc đó (hook HK7 cũ, đã bỏ ở ops#77) đánh giá phần đó là code cho một tháng duy nhất. Tháng đó dự báo theo tốc độ cũ nên có thể đỏ giả; chế độ gộp deploy staging vốn đã bật trong khoảng đó, nên báo đỏ không đổi việc phải làm. Đọc bảng theo repo trong issue để biết phần nào tăng.
- Từ ngày 3, dự báo trên 1.700 là đỏ. `merge-gate` ghi issue "Ngân sách Actions <YYYY-MM>" (label `type:task`), đỏ thì thêm `priority:P1`, `needs:owner`.

`card-report` (mỗi đêm) in thêm ba dòng: dung lượng artifact chưa hết hạn so với 500 MB (đỏ trên 400 MB), run đỏ trên `main` trong 24 giờ (một deploy staging đỏ mà merge sau không chạm site thì staging đứng lại, điều phối chạy `gh run rerun <id>`), và dòng dự báo của issue ngân sách, cảnh báo khi issue cũ hơn 48 giờ.

Artifact: `evidence-shots` và `qa-failure-*` giữ 3 ngày, `suite-timing-*` giữ 7 ngày; bước upload có `continue-on-error: true`, nên kho artifact đầy không làm đỏ job.

## Runner trên PC

Runner chạy trên Windows bằng tài khoản của owner, không cần WSL (owner 2026-12-12: chạy thường trực, không tài khoản Windows riêng). Tác vụ chạy ở session 0 và không có quyền quản trị; chỉ bước đăng ký tác vụ cần quyền quản trị (mục [Không cửa sổ](#không-cửa-sổ)). Dùng PowerShell 7, Git Bash, Node 22 và GitHub CLI đã đăng nhập. Các script nằm trong `scripts/tooling/pc-ci/`. Không tạo tài khoản Windows hay thay đổi quyền ổ đĩa. Lệnh chỉ có `-Slot` sẽ dừng trước khi dọn dữ liệu.

**Vòng phục vụ** (`runner-slot.ps1 -Slot 1 -CurrentUser -Serve`): mỗi 20 giây đọc lượt `queued` và `in_progress` của repo bằng `gh` (`tt-pc-runner` không đọc được Actions), đưa `pick-job.mjs` chọn job `queued` cũ nhất có đúng một nhãn là nhãn của chính lượt đó, chỉ khi lượt thuộc `ci.yml` hoặc `docs.yml`, sự kiện `pull_request`, `push`, `schedule` hoặc `workflow_dispatch`, head ở chính repo, owner tạo lượt và (với PR) mở PR. Job được chọn chạy trên runner JIT chỉ mang nhãn đó, trong thư mục mới `slot1\job-<guid>`, xóa khi xong; runner rảnh 3 phút thì bị gỡ. Lượt bị từ chối ghi log một lần kèm lý do. Mỗi vòng chạy một job một lúc, một vòng cho mỗi slot (mutex `Global\tt-ci-serve-slot<n>`, thấy được cả vòng chạy tay ở session của owner); `config.json` (`slots`, hiện 4) cho số vòng chạy song song. Bộ test trình duyệt của matrix `ci.yml` (mọi bộ trừ `fast`) hỏi nhãn `tt-pc-<run_id>-<attempt>-heavy`: runner của nó chỉ nhận job nặng, và cùng lúc chỉ có `heavy` (trong `config.json`, mặc định 1) job như vậy chạy, vì nhiều bộ trình duyệt chạy cùng lúc trên một máy làm test bám thời gian lúc đạt lúc đỏ (phiên Nightly đo 2026-12-12); job nhẹ (`select`, `fast`, lint, docs, deploy) lấp các slot còn lại. Giữa lúc chọn job và lúc runner nhận, job vẫn hiện `queued`, nên vòng giữ chỗ bằng file `E:\tt-ci\claims\<job id>` chỉ một vòng tạo được; các vòng khác bỏ qua job đã giữ (`pick-job.mjs`). File giữ chỗ bị xóa khi job xong, quá 90 phút (vòng bị tắt giữa chừng) thì bỏ. Thư mục làm việc của runner (`work_folder`) là `slot<n>\work`, giữ lại giữa các job của slot đó: `actions/checkout` chỉ tải phần đổi thay vì clone khoảng 1,5 GB mỗi job (bốn slot clone cùng lúc từng làm checkout mất 14 phút), rồi reset và dọn cây trước mỗi job. Job song song không đụng nhau: mỗi job một thư mục runner và `HOME`, `TEMP` riêng, mỗi slot một thư mục làm việc, preview và `wrangler dev` mở cổng trống, trình duyệt Playwright dùng chung ở `runtime\` chỉ đọc. File `E:\tt-ci\pause` giữ vòng lại mà không thoát; xóa file thì chạy tiếp. Repo không private thì không nhận job.

**Dựng lần đầu** (PR thêm vòng phục vụ không có check xanh nào khi phút hosted đã hết):

1. `build-runtime.ps1`, rồi `runner-slot.ps1 -Slot 1 -CurrentUser -CheckOnly`.
2. Owner đặt biến: `gh variable set CI_RUNNER --body pc`. Từ lúc này Automerge, Owner gate và Card close dừng.
3. Từ checkout sạch của nhánh PR (đã đọc diff): `pwsh -NoProfile -File scripts\tooling\pc-ci\runner-slot.ps1 -Slot 1 -CurrentUser -Serve`. Đẩy lại PR (hoặc chạy lại lượt) để `ci.yml`, `docs.yml` hỏi nhãn PC.
4. Check xanh thì owner merge tay PR đó (một lần; `merge-gate` chưa chạy). Dừng vòng tay bằng Ctrl+C.
5. `install-tasks.ps1 -Commit <merge sha>`: ghim code, đăng ký tác vụ `TT CI merge gate` và `TT CI runner <n>` cho mỗi slot (vòng phục vụ, lúc đăng nhập, session 0, không quyền quản trị).

| Script | Hành vi |
| --- | --- |
| `install-tasks.ps1 -Commit <sha> [-NoTasks]` | Kiểm commit: nằm trên `origin/main`, là merge commit của PR đã merge, head có `static-release` và `qa-docs` xanh. Ghim `scripts/tooling/pc-ci`, closure của `merge-gate.mjs` (`import-closure.mjs --no-packages`) và file dữ liệu mà closure đọc cạnh mình bằng `new URL('<đường dẫn tương đối>', import.meta.url)` (`data`, như `docs/operations/ops-card-map.json`), chạy `--self-test`, giữ ba bản gần nhất. Chạy `register-tasks.ps1` của bản ghim với quyền quản trị, rồi dừng mọi vòng cũ ở mọi session và chạy lại tác vụ. Job đang chạy bị cắt: trước khi cài, tạo `E:\tt-ci\pause` và chờ `E:\tt-ci\claims` trống. |
| `register-tasks.ps1 -Pwsh <exe> -Slots <n> -User <máy\user>` | Đăng ký tác vụ merge gate, mỗi slot của `config.json` một tác vụ `TT CI runner <n>` và cập nhật runtime hằng tuần, kiểu đăng nhập S4U, mỗi tác vụ chạy script qua `start-limited.ps1`; gỡ tác vụ `TT CI runner` của slot thừa. Ghi lỗi vào `logs\install.log`. |
| `start-limited.ps1 -Script <file> [-Arguments <chuỗi>]` | Hạ token đầy đủ của tác vụ S4U về mức Safer "Normal User" (Administrators chỉ để từ chối, integrity medium), chạy script cùng thư mục bằng token đó, chờ và trả mã thoát |
| `build-runtime.ps1` | Tải `actions/runner` bản Windows (kiểm SHA-256 trong release notes) và Chromium, WebKit đúng phiên bản Playwright trong lockfile của `origin/main` vào `runtime\`, đổi chỗ bản cũ, ghi `runtime.json` |
| `check-isolation.ps1` | Chỉ áp dụng khi kiểm tra tài khoản tách biệt bằng `-CheckOnly` không kèm `-CurrentUser`. không được liệt kê hay ghi thư mục nào trong `-Denied`, phải ghi được slot của mình; vi phạm thì thoát 1 và slot không đăng ký runner |
| `runner-slot.ps1 -Slot <n> -CurrentUser -Serve` | Vòng phục vụ ở trên. Tác vụ `TT CI runner <n>` chạy nó từ bản ghim. |
| `runner-slot.ps1 -Slot <n> -CheckOnly` | Thử cục bộ bằng tài khoản CI trong thư mục con mới của slot. Kiểm tra cô lập, quyền chỉ đọc của runtime và chạy `Runner.Listener.exe --version`. Không dừng tiến trình, không dọn slot, không dùng token GitHub hay đăng ký runner. Chỉ dọn thư mục thử vừa tạo sau khi kiểm tra. |
| `merge-gate.ps1 [-DryRun] [-Once]` | Mỗi 60 giây chạy `merge-gate.mjs` của bản ghim, token trong env của tiến trình con; mutex chặn hai vòng chạy chồng |
| `store-token.ps1 -Name <tên>`, `check-token.ps1` | Lưu và kiểm token |

Token là file DPAPI `$HOME\.truongthinh\tt-pc-runner.dpapi`, `tt-pc-gate.dpapi`, cùng định dạng với lệnh owner dùng: `Read-Host -AsSecureString | ConvertFrom-SecureString | Set-Content`. `Read-PcToken` (`pc-ci.psm1`) đọc lại bằng `ConvertTo-SecureString`, giải mã chỉ trong tiến trình; token không vào job, slot chỉ đưa cho job cấu hình JIT dùng một lần. `pnpm token:roll tt-pc-runner` (hoặc `tt-pc-gate`) cũng ghi qua `store-token.ps1`.

| Token | Quyền | Dùng ở |
| --- | --- | --- |
| `tt-pc-runner` | Administration: Read and write; repo `TruongThinhWebsite` và `PrintWork` | `runner-slot.ps1`: cấu hình JIT, dọn runner thử của lần chạy hiện tại, đọc `private` |
| `tt-pc-gate` | Contents, Pull requests, Issues, Commit statuses: RW; Actions, Variables: R; tài khoản "Plan: read". Token fine-grained không có quyền Checks, nên kết quả `static-release`, `qa-docs` đọc qua job của Actions (`scripts/ci/main-chain.mjs`) | `merge-gate`, `install-tasks.ps1` |

Bump Playwright mà trình duyệt trong `runtime\` lệch phiên bản thì job đỏ, vì `install-browsers.sh` không cài khi có `TT_CI_BROWSERS_READONLY=1`: chạy lại `build-runtime.ps1`.


## Không cửa sổ

CI trên PC không mở cửa sổ nào trên màn hình owner, kể cả khi job bị hủy hay test mở tiến trình console.

Nguyên nhân cũ (2026-12-12, năm cửa sổ "Terminal" trống): tác vụ chạy trong session của owner qua `conhost --headless`. Khi hủy một bước, `Runner.Worker` gửi Ctrl+C bằng `FreeConsole`, `AttachConsole`, `GenerateConsoleCtrlEvent` rồi `FreeConsole` lần nữa, không gắn lại console (`ProcessInvoker.cs` của `actions/runner` v2.339.0). Các bước sau đó (post step, dọn job) chạy với `CreateNoWindow = false` để dùng chung console của Worker, nên Windows cấp console mới có cửa sổ và giao nó cho Windows Terminal (terminal mặc định). Tiến trình thoát mã khác 0 nên tab chết vẫn mở. Tái hiện: tiến trình không console gọi `FreeConsole` rồi chạy `cmd` với `CreateNoWindow = false`; trong session của owner sinh `OpenConsole.exe` của Windows Terminal, trong session 0 chỉ sinh `conhost.exe` của session 0.

Cách chặn, không phụ thuộc từng job:

- Mọi tác vụ `TT CI` đăng ký kiểu S4U ("chạy dù người dùng có đăng nhập hay không", không lưu mật khẩu), nên chạy ở session 0. Cửa sổ ở session 0 không lên màn hình owner. Không cần mật khẩu hay tài khoản Windows mới.
- S4U nhận token quản trị đầy đủ kể cả với `RunLevel Limited` (Windows chỉ tách token khi đăng nhập tương tác). `start-limited.ps1` hạ token trước khi chạy script, nên vòng phục vụ, runner và job vẫn không có quyền quản trị; `runner-slot.ps1 -Serve` vẫn từ chối chạy khi có quyền quản trị.
- Cùng tài khoản và phiên đăng nhập, nên file token DPAPI và `gh` (keyring) vẫn mở được khi owner đã đăng nhập. Tác vụ khởi động lúc owner đăng nhập. Khi owner đăng xuất hoặc máy vừa khởi động lại mà chưa ai đăng nhập, chưa thử token còn đọc được hay không.
- Đăng ký tác vụ S4U cần quyền quản trị: `install-tasks.ps1` chạy `register-tasks.ps1` bằng `Start-Process -Verb RunAs`. Máy này đặt UAC nâng quyền không hỏi (`ConsentPromptBehaviorAdmin` = 0) nên không cần owner bấm gì; đổi chính sách đó thì lần cài sau hiện hộp UAC.
- Dừng vòng bằng `Stop-ScheduledTask` (kèm dừng tiến trình `runner-slot.ps1 -Serve` như `install-tasks.ps1`) hoặc tạm giữ bằng file `pause`.

## Cô lập

Job chạy bằng quyền tài khoản Windows của owner: đọc được file của owner và giải được token DPAPI trong `$HOME\.truongthinh`. Owner chấp nhận rủi ro này ngày 2026-12-12 thay cho tài khoản riêng. Rào chắn còn lại: chỉ lượt do owner tạo trên PR do owner mở mới hỏi nhãn PC, `pick-job.mjs` kiểm lại điều đó trên PC trước khi đăng ký runner, head phải ở chính repo, repo phải private, và Dependabot vẫn chạy trên GitHub. Từ 2026-12-12 (owner: "chuyển hết về local PC") các workflow giữ secret cũng chạy trên PC: deploy (`deploy-demo.yml`, `deploy-admin.yml`, `release.yml`, `rollback.yml`), CMS (`cms-check.yml`, `cms-parity.yml`, `cms-pull.yml`) và việc định kỳ (`card-report.yml`, `card-sweep.yml`, `skill-bump.yml`, `nightly-report.yml`, `issue-label.yml`). `pick-job.mjs` (`POLICY`) chỉ nhận chúng từ code của `main`: `push` lên `main`, lịch, sự kiện issue, hay dispatch trên `main` do tài khoản owner chạy; chúng được phục vụ trước job PR, job PR trước lượt đêm. Secret Cloudflare, CMS và ops vì vậy có mặt trên PC trong lúc job chạy, cùng tài khoản với job PR chạy song song; token Cloudflare vốn đã nằm trong biến môi trường của owner. `cms-variants.yml` vẫn chạy trên GitHub vì cần `apt-get`, `ffmpeg` và AWS CLI của Ubuntu; `automerge.yml`, `owner-gate.yml`, `card-close.yml` bỏ qua job khi `CI_RUNNER` có giá trị nên không tốn phút. Mỗi job dùng thư mục mới và bị xóa khi xong; biến môi trường không ngăn job đọc dữ liệu của tài khoản. Không merge PR có code lạ khi chưa đọc diff, vì job chạy code của nhánh.

## Còn mở

- Bộ `fast` xanh trên PC từ lượt 2026-12-12 (#1271). Job đặt `core.longpaths` cho Git (thư mục job sâu, `type-diff.mjs` checkout base bên dưới) và gọi PowerShell 7 bản Store qua thư mục alias `%LOCALAPPDATA%\Microsoft\WindowsApps` cuối PATH. Còn bỏ qua trên PC: 8 test cần `ffmpeg` (máy chưa cài), 2 test cần POSIX; trên `ubuntu-latest` chúng chạy.
- `cms-variants.yml` còn trên GitHub, tốn phút khi dispatch; PR của Dependabot chạy CI trên `ubuntu-latest`.
- PrintWork (bước 8b) cần Docker, mà Docker trên Windows cũng cần hypervisor.
- Review PR script PC để lại cho bước 6 và 7:
  - `actions/runner` chỉ kiểm hash do chính máy chủ đó công bố, chưa ghim phiên bản;
  - cấu hình JIT nằm trên dòng lệnh `Runner.Listener.exe`, tiến trình cùng tài khoản và admin đọc được; nó chỉ đăng ký một runner cho một job;
  - `install-tasks.ps1` khớp check theo tên và app GitHub Actions, chưa theo đường dẫn workflow.
- `ci-deploy` ghi cả secret mức repo: workflow nào cũng đọc được, kể cả của branch (rủi ro kẻ A của thiết kế; đóng hẳn bằng gói Pro).
- Luật secret của workflow không có hook (ops#77 chỉ giữ hook bảo vệ): `qa:docs` bắt lỗi lúc push (HK7) và trên CI.

## Chú thích thuật ngữ

- **Runner PC**: máy owner đăng ký làm self-hosted runner của GitHub Actions; mỗi lần chạy chỉ nhận một job.
- **Vòng phục vụ**: tiến trình trên PC đọc hàng đợi của repo và tạo runner JIT cho từng job hợp lệ.
- **Runner JIT**: runner GitHub đăng ký cho đúng một job rồi tự hủy.
- **Hypervisor**: lớp ảo hóa phần cứng mà WSL2 và Docker cần.
- **Giai đoạn đầu**: khoảng thời gian cả đường cũ và đường mới cùng có trong repo; biến `CI_RUNNER` chọn đường.
- **`merge-gate`**: tiến trình Windows gắn `type:task`, ghi `gated.json` và merge PR đủ điều kiện.
- **Closure import**: tập file một file nạp theo chuỗi `import` tĩnh.
- **ETag**: mã phiên bản phản hồi của API; gửi lại trong `If-None-Match` thì nhận 304 khi không đổi.
- **Chế độ gộp**: deploy staging theo lịch 6 giờ thay vì mỗi lần merge, để tiết kiệm phút.
- **S4U**: kiểu đăng nhập của Task Scheduler chạy tác vụ bằng tài khoản người dùng mà không cần mật khẩu, ngoài session của màn hình.
- **Session 0**: phiên Windows của dịch vụ và tác vụ nền, không có màn hình người dùng.
- **Token**: (ở mục Không cửa sổ) bộ quyền Windows gắn với tiến trình; token quản trị đầy đủ có quyền admin.
- **Phút hosted**: phút chạy trên runner của GitHub, tính vào quota 2.000 mỗi tháng của tài khoản.
