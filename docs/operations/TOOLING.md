---
source:
  - scripts/tooling/setup.mjs
  - scripts/tooling/setup/**
  - tooling-versions.json
---

# Agent tooling

Repository chứa policy, wrapper, test, watcher và lệnh cài; không commit bản cài skill. Claude Code đọc skill ở
`.claude/skills/`; Antigravity và Codex đọc `.agents/skills/`. Hai thư mục cùng bộ skill, khác đường dẫn EGM và lệnh nên
không gộp bằng link. Skill theo commit `adopted` của từng nguồn; runtime và CLI ghim bản phát hành cũ ít nhất 7 ngày trong
`tooling-versions.json`.

## Cài và cập nhật

Máy mới, repair, hoặc sau khi `main` đổi `tooling-versions.json`, chạy ở checkout chính:

```powershell
corepack enable
node scripts/tooling/setup.mjs            # thêm --skip-browsers khi browser engine đã có
node scripts/tooling/setup.mjs --check
```

`setup.mjs` cài skill, persona, lệnh, MCP (`.mcp.json`), Graphify, Serena, Playwright browser, dependency (`pnpm install
--frozen-lockfile`) và Git hook vào thư mục project; mọi đường dẫn cài bị ignore. Việc nó sửa trong file chép, điều
`--check` kiểm và nguồn nào góp gì nằm trong `scripts/tooling/setup.mjs`, `scripts/tooling/setup/sources.mjs`. Sau khi
chạy, mở session mới để host nhận skill và MCP.

Worktree do Claude Code tạo trong `.claude/worktrees/` nạp skill, persona của checkout chính; `.worktreeinclude` chỉ chép
phần còn thiếu (lý do ghi trong file đó).

Cập nhật skill: workflow `skill-bump.yml` (`scripts/ci/skill-bump.mjs`) ghi commit mới mỗi nguồn lên nhánh `skills-state`,
adopt sau 7 ngày chờ; `node scripts/tooling/setup.mjs --update` cài bản adopted, `--check` lỗi thì tự cài lại bản cũ.
Runtime, CLI đổi bản qua PR sửa `tooling-versions.json`; dependency và GitHub Actions qua Dependabot (cooldown 7 ngày).

Wrangler không là dependency: `pnpm demo:wrangler` gọi bản ghim qua `pnpm dlx`. `cjxl`, `djxl` (libjxl, cài bằng
`scripts/tooling/install-jxl.sh`) chỉ cần khi sinh JXL.

Không cài: lifecycle hook của upstream (rule global cấm; ponytail luôn ở `ultra` qua hook riêng HK16; ngoại lệ owner
2026-12-13: graphify `hook-guard`, `serena-hooks` qua [HK17, HK18](hooks.md#hk17-graphify-trước-khi-đọc-hoặc-tìm-thô)), statusline ponytail, bước per-repo `graphify claude install`.

## Hook

Hook của agent, nơi đăng ký và nguyên văn lời chặn: [hooks](hooks.md); Git hook của Graphify: [graphify](graphify.md).

## Thread cloud

Owner dán nguyên file `scripts/tooling/cloud-setup.sh` vào ô **Setup script** của cloud environment, hoặc nhờ agent dán
bằng tool `update_environment`. Script chạy bằng root trước phiên, có thể trước khi clone repo, và luôn exit 0; kết quả
từng bước ghi vào `/opt/agent-tools/setup.log`. Bốn bước: (1) runtime `uv` và Python cho Serena; (2) hook scope user cho
mọi sự kiện của `.claude/settings.json`, vì thread Projects (thử ngày 2026-12-06) chỉ chạy hook scope user; (3)
`core.hooksPath` toàn cục với `pre-push` gọi `scripts/tooling/hooks/pre-push.mjs` của repo; (4) `setup.mjs --cloud` trong
mỗi clone dưới `/home/user` (cài bộ skill thành plugin scope user, không cài Graphify). Logic cài nằm ở `setup.mjs`, nên
đổi ở đó không cần dán lại; đổi bảng hook trong script thì dán lại.

Ô Setup script nhận tối đa 100 dòng, mỗi dòng tối đa 200 byte, không ký tự điều khiển trừ tab;
`tests/tooling/cloud-setup.test.mjs` kiểm, nên file luôn dán nguyên được. Script chỉ giữ chú thích ngắn, lý do ghi ở mục
này. Biến cho test: `CLOUD_SETUP_ROOT` thêm tiền tố cho mọi đường dẫn máy, `CLOUD_SETUP_OFFLINE=1` bỏ bước cài qua mạng;
thiếu `CLOUD_SETUP_ROOT` thì script chỉ chạy trên Linux bằng root.

GitHub trên cloud chỉ có `gh api` REST. Playwright trên cloud cài engine vào cache user:

```bash
PLAYWRIGHT_BROWSERS_PATH=$HOME/.cache/ms-playwright pnpm exec playwright install --with-deps firefox webkit chromium
```

## Chọn model

Nguồn của `model` và `model_map` trong [AGENTS.md](../../AGENTS.md#routing). Điểm lấy ngày 2026-12-19:
[Artificial Analysis](https://artificialanalysis.ai/#capability-indexes) Intelligence Index v5.1 (AA, thấp hơn v5.0.2
khoảng 3 điểm) và Engineering Index (Eng, mục Capability Indexes, gồm agentic coding và terminal); LiveBench 2.0 (LB,
chỉ có một mức effort mỗi model).

| Model | Effort | AA | Eng | Phút/task | LB tổng, Coding, Agentic, Browser, Data |
| --- | --- | --- | --- | --- | --- |
| Claude Opus 5.5 | max, xhigh, high, medium, low | 55, 54, 48, 45, 32 | 61, 58, 54, 50, 40 | 29, 19, 11, 8, 4 | 82.3, 79.3, 72.8, 88.4, 80.3 |
| Claude Sonnet 5.5 | max, xhigh, high, medium, low | 52, 46, 38, 28, 23 | 55, 50, 42, 34, 31 | 39, 18, 9, 5, 3 | 75.4, 68.7, 62.5, 89.3, 59.5 |
| Claude Haiku 5.5 | max, xhigh, high, medium, low | 34, 31, 26, 22, 17 | 39, 36, 32, 29, 25 | 18, 11, 8, 5, 3 | 67.5, 68.8, 47.9, 69.5, 53.1 |
| GPT-6.2 Sol | max, xhigh, high, medium, low | 54, 52, 51, 48, 36 | 57, 55, 54, 51, 40 | 12, 7, 6, 5, 2 | 80.0, 77.8, 63.6, 88.2, 81.1 |
| Gemini Helium | xhigh, high, medium, low, minimal | 55, 50, 40, 25, 21 | 59, 55, 47, 34, 29 | 11, 6, 3, 1, 1 | 80.9, 73.8, 72.0, 96.1, 81.9 |
| Gemini 4 Neon | xhigh, high, medium, low | 59, 57, 51, 39 | 63, 61, 56, 46 | 21, 14, 8, 4 | 85.7, 79.0, 82.6, 95.6, 85.3 |

Cách đọc vào routing:

- `model_map` ghép theo Eng gần nhất: Haiku `medium` (29) với Sol `low`, Helium `low`; Sonnet `high` (42) với Sol `low`,
  Helium `medium`; Opus `high` (54) với Sol `high`, Helium `high`; Opus `xhigh` (58) với Sol `xhigh`, Neon `high`.
  ID model của Antigravity chưa đối chiếu với danh sách trong app.
- Haiku, Sonnet tối đa `high`: Sonnet `xhigh` (Eng 50, 18 phút) bằng Opus `medium` (50, 8 phút), nên lên bậc là đổi sang Opus.
- Sonnet giữ cho QA trình duyệt, văn phong, docs (LB Browser 89.3, cao hơn Opus); performance dùng Opus vì Sonnet yếu
  phân tích dữ liệu (LB Data 59.5).
- Không tự dùng Claude Fable 5.2 (AA 62, $32.6/task), GPT-6.3 Astra (61, $8.1), Gemini 4 Carbon (55, $8.8, kém Helium
  cùng điểm $3.8). Owner gọi thì dùng.

Cập nhật bảng khi AA hoặc LiveBench đổi phiên bản, hoặc có model mới vào `model_map`.

## MCP

| MCP | Policy | Mục đích |
| --- | --- | --- |
| Graphify | required | Architecture, relationship, project-content graph |
| Serena | required | Declaration, reference, diagnostics trên working tree |
| Chrome DevTools | required | Debug browser không cửa sổ (`--headless`); QA gate vẫn là Playwright và CDP script |
| Cloudflare API | tùy chọn (`mcp.cloudflare.enabled`) | Đọc tài nguyên Cloudflare; owner đăng nhập OAuth, chỉ tick quyền đọc |

Owner chốt 2026-10-31: ba MCP required là bộ chuẩn cho mọi project. Chrome không được cướp focus trên PC.
`patches/playwright-core@1.64.1.patch` bật JPEG XL và chặn Service Worker trong Chromium của Playwright; nâng Playwright thì
xem lại patch.

Modern Web Guidance (owner 2026-11-30): baseline target của site là Baseline Widely available; tính năng mới hơn cần
fallback ghi trong spec sở hữu.

## API key

Quy ước owner chốt 2026-10-18:

- Repo secret GitHub là nơi lưu gốc mọi API key, mỗi key một tên viết hoa (`CLOUDFLARE_API_TOKEN`, ...).
- Máy chạy script ngoài Actions giữ bản sao cùng tên: PC là biến môi trường user (owner tự thêm), cloud là secret của cloud
  environment. Đổi key thì sửa repo secret trước, rồi bản sao.
- Script đọc key từ biến môi trường cùng tên. Agent không in, ghi log, commit hay chép giá trị key, không nhờ owner dán
  key vào chat.
