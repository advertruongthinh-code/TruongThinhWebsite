---
source:
  - scripts/tooling/pc-ci/**
---

# CI trên PC

Hai đường CI cùng có trong repo, chọn bằng biến repo `CI_RUNNER`. Repo private trên gói Free thì job chạy code của PR chạy
trên PC owner và tiến trình Windows `merge-gate` gate, gộp PR; repo public thì mọi job chạy trên runner của GitHub. Thiết
kế: [#1351](https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/1351#issuecomment-7647327602). Hành vi chi
tiết nằm trong workflow và script; trang này chỉ giữ cách chọn đường, luật và lệnh vận hành.

## Hai giai đoạn theo `CI_RUNNER`

| Biến | Job PR của `ci.yml`, `docs.yml` | Gate và merge | Deploy staging, admin | Card |
| --- | --- | --- | --- | --- |
| Rỗng (hiện nay: repo public từ 2026-12-12) | `ubuntu-latest` | `owner-gate.yml`, `automerge.yml` | Job `deploy-demo`, `deploy-admin` của `ci.yml` sau khi `static-release` xanh trên `main` | `card-close.yml` |
| Có giá trị (ví dụ `pc`; khi repo private lại) | Runner PC cho lượt owner tạo, `ubuntu-latest` cho Dependabot | `merge-gate` trên Windows | `deploy-demo.yml`, `deploy-admin.yml` tự chạy (mục [Deploy](#deploy)) | `merge-gate` chạy `close-card.mjs` sau mỗi lần merge của nó (`card-close.yml` tắt); merge tay thì `Card sweep` đóng card ban đêm |

Bật đường PC: `gh variable set CI_RUNNER --body pc` (vòng phục vụ PC phải đang chạy). Quay lại: `gh variable delete CI_RUNNER`.
Workflow có điều kiện `vars.CI_RUNNER == ''` chỉ chạy ở đường đầu. Lần dựng nội dung CMS (`ci.yml` với `content: true`)
chỉ chạy job `content-deploy`, bất kể biến.

## Fallback khi GitHub từ chối

Học theo `runner-fallback.yml` của PrintWork (#1670). Mỗi vòng `merge-gate` chạy `scripts/ci/runner-fallback.mjs` trước khi
gate. Bước này chỉ chạy khi repo private (kể cả khi `CI_RUNNER` rỗng) và chỉ xét run của chính repo do owner kích (cùng luật
`refusal()` trong `pick-job.mjs`):

- Run `ci.yml` hay `docs.yml` có job hỏng mà không có runner, không có bước nào, và annotation nói về billing, spending
  limit hay quota: đặt `CI_RUNNER_SINCE=<tháng UTC>` rồi `CI_RUNNER=pc`, sau đó chạy lại các job hỏng (tối đa tới lượt 3). Lượt
  chạy lại đi sang PC.
- Sang tháng mới: `CI_RUNNER` có `CI_RUNNER_SINCE` cũ thì bị xóa cả hai, CI quay về GitHub. `CI_RUNNER` owner tự đặt (không
  có `CI_RUNNER_SINCE`) thì không động tới.
- Job trên PC mất runner giữa chừng (annotation `lost communication`, `shutdown signal`): chạy lại một lần.

Token `tt-pc-gate` cần quyền ghi Variables và Actions của repo này (`scripts/tooling/tokens.mjs`); owner sửa quyền token.
Quyền ghi này cũng cho token dispatch workflow (kể cả `release.yml`) và đổi biến repo, nên lộ token trên PC là rủi ro lớn hơn.
Thiếu quyền ghi thì vòng ghi `HTTP 403` kèm lời nhắc vào `gate.log` và thử lại vòng sau. Không đọc được annotation thì job chưa
chạy bước nào vẫn tính là bị từ chối, còn job mất runner thì bỏ qua. File `stopped` dừng cả bước này.

Giới hạn, kiểm thật khi repo chuyển private (card #1673): lượt chạy lại giữ `github.actor` của lượt đầu, nên run do
`github-actions[bot]` kích (Automerge) vẫn chạy trên GitHub và bị từ chối tiếp; owner đặt `CI_RUNNER` bằng tay trong tháng
fallback đã bật thì sang tháng vẫn bị xóa (xóa luôn `CI_RUNNER_SINCE` để giữ).

## Deploy

Đường `CI_RUNNER` rỗng: `ci.yml` gọi deploy sau khi `main` xanh. Đường PC:

- Giới hạn: hàng đợi `deploy-staging` chỉ giữ một run chờ, nên một lần dựng nội dung CMS tới lúc một run khác đang deploy có
  thể thay lần deploy code đang chờ. Code đó lên staging ở lần `push` chạm site kế tiếp, lượt hằng tuần hoặc khi chạy tay.
- Staging (`deploy-demo.yml`): `push` lên `main` chạm một file trong `on.push.paths` (định nghĩa duy nhất, kiểm bằng
  `tests/tooling/deploy-paths.test.mjs`), lượt hằng tuần, hoặc `gh workflow run deploy-demo.yml`. Chế độ gộp:
  `gh variable set STAGING_DEPLOY --body batched` (lượt 6 giờ một lần), tắt bằng `gh variable delete STAGING_DEPLOY`.
- Admin (`deploy-admin.yml`): mỗi đêm và khi dispatch. PR đổi code CMS mà owner cần dùng ngay thì sau merge thread chạy
  `gh workflow run deploy-admin.yml`; merge vào `main` vốn là đồng ý deploy ([phát hành tĩnh R11](../../../docs/designs/shared/static-release.md#r11-phát-hành-demo-cloudflare)).
- Release (`release.yml`): khi repo public, lượt không input chờ owner duyệt trên GitHub; repo private trên gói Free thì không dừng ([R11](../../../docs/designs/shared/static-release.md#r11-phát-hành-demo-cloudflare)), rồi job `check-main` đòi lượt `static-release` mới nhất của commit xanh; đỏ thì chờ CI xong rồi mở một lần phát hành mới (không chạy lại run cũ). Phát hành từ CMS chỉ đòi một lượt xanh ([dữ liệu CMS R6](../../../docs/designs/cms/cms-data.md#r6-đường-dựng-trong-ci)).

## Secret

Repo private trên Free bỏ qua environment secret, nên job đọc secret mức repo. `secretWorkflowErrors`
(`scripts/docs/agents-rules.mjs`, chạy trong `qa:docs`) giữ luật: workflow có trigger `pull_request` hoặc
`pull_request_target` không có `secrets.<TÊN>`, chỉ `ci.yml` được `secrets: inherit`. Luật chỉ chặn sai sót: người sửa
được workflow vẫn chạy được bản của branch bằng `gh workflow run --ref`.

## merge-gate

`scripts/ci/merge-gate.mjs`, chạy mỗi phút từ bản ghim trên PC: kiểm chuỗi cha của `main` (`scripts/ci/main-chain.mjs`;
sai thì tạo `E:\tt-ci\gate\stopped` và ngừng merge tới khi agent điều tra, xóa file), gắn `type:task` bằng `gate()` của
`scripts/ci/owner-gate.mjs` (không bao giờ gắn `hold`, owner 2026-12-13), rồi merge PR có `static-release` (từ `ci.yml`) và `qa-docs`
(từ `docs.yml`) xanh, không draft, không `hold`, và chạy `scripts/ci/close-card.mjs` cho PR vừa merge; PR bật auto-merge
gốc của GitHub thì tắt (#1668). Repo public thì nó chạy cạnh Automerge để gộp PR sửa `.github/workflows/` (token của
Automerge không có quyền `workflows`); repo private mà `CI_RUNNER` rỗng thì thoát. `--dry-run` in việc sẽ làm mà không ghi gì.

## Ngân sách

Quota 2.000 phút Linux mỗi tháng của cả tài khoản (chỉ tính khi repo private). `merge-gate` mỗi sáng ghi issue "Ngân sách
Actions <YYYY-MM>" theo `scripts/ci/budget.mjs`; từ ngày 3, dự báo trên 1.700 phút là đỏ (`priority:P1`, `needs:owner`).
`card-report` mỗi đêm báo run đỏ trên `main`; khi repo private thì thêm dung lượng artifact và dòng dự báo đó.

## Runner trên PC

Chạy bằng tài khoản Windows của owner, không WSL, không quyền quản trị (owner 2026-12-12). Script ở `scripts/tooling/pc-ci/`;
lệnh vận hành:

- Cài hoặc cập nhật: `install-tasks.ps1 -Commit <merge sha>` (commit phải là merge commit xanh trên `main`; ghim code, đăng
  ký tác vụ `TT CI merge gate` và `TT CI runner <n>` kiểu S4U ở session 0 nên không mở cửa sổ trên màn hình). Trước khi cài,
  tạo `E:\tt-ci\pause` và chờ `E:\tt-ci\claims` trống.
- Tạm giữ: tạo file `E:\tt-ci\pause`; xóa file thì chạy tiếp.
- Nâng Playwright mà trình duyệt trong `runtime\` lệch phiên bản: chạy lại `build-runtime.ps1`.
- Token `tt-pc-runner`, `tt-pc-gate` là file DPAPI trong `$HOME\.truongthinh`, ghi bằng `store-token.ps1` hoặc
  `pnpm token:roll <tên>`; quyền từng token ghi trong `TOKENS` của `scripts/tooling/tokens.mjs`, `check-token.ps1` kiểm.

Job chạy bằng quyền tài khoản owner, đọc được file và token DPAPI của owner (owner chấp nhận 2026-12-12). Rào chắn: chỉ
lượt owner tạo trên PR owner mở mới hỏi nhãn PC, `pick-job.mjs` kiểm lại trên PC, head phải ở chính repo, repo phải
private. Workflow giữ secret chỉ được nhận từ code của `main`. Không merge PR có code lạ khi chưa đọc diff.
