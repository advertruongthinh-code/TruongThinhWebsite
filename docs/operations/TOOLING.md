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

Hook của agent, nơi đăng ký và nguyên văn lời chặn: [hooks](hooks.md). Agent chạy `git push` với thời gian chờ lệnh
600.000 ms vì `pre-push` (HK7) chạy `qa:docs` và ESLint. Graphify tự cài `post-commit`, `post-checkout` của nó
([graphify](graphify.md)).

## Chọn skill theo việc

Mặc định chọn skill theo bảng này; owner gọi skill nào trực tiếp thì dùng skill đó. Skill có hai bản (repo và plugin)
thì dùng bản của repo. Skill ghi dạng lệnh slash để `setup.mjs --check` đỏ khi bảng nhắc skill không cài.

| Việc | Luồng skill | MCP, tool | Subagent |
| --- | --- | --- | --- |
| Thiết kế feature mới | `/egm-brainstorm`, `/egm-draft`, `/egm-review`, `/egm-resolve`, rồi `/planning-and-task-breakdown` | Graphify | persona EGM |
| Thi công | `/incremental-implementation` cùng `/test-driven-development`; việc nhỏ: `/egm-lite` | Serena | không |
| Front end | `/modern-web-guidance` trước, rồi `/frontend-ui-engineering`; giao diện mới hoặc polish: `/impeccable` | Serena, Chrome DevTools | `accessibility-auditor` |
| Back end (Worker, D1, R2) | `/workers-best-practices`, `/wrangler`, `/api-and-interface-design`, `/security-and-hardening` | Serena, Cloudflare | `security-auditor` |
| Hiệu năng theo thiết bị, trình duyệt | `/web-perf` để đo, `/performance-optimization` để sửa | Chrome DevTools trace, Playwright firefox và webkit, [Android thật](android-real-device-debugging.md) chỉ ca xấu nhất | `web-performance-auditor` |
| Debug theo thiết bị, trình duyệt | `/debugging-and-error-recovery`, `/browser-testing-with-devtools` | Chrome DevTools, Playwright, [Android thật](android-real-device-debugging.md) | không |
| Refactor | `/code-simplification`; bỏ hệ cũ: `/deprecation-and-migration` | Graphify (impact), Serena (references) | không |
| Code review | `/ponytail-review` cùng `/code-review-and-quality`; PR lớn thêm lệnh review có sẵn của Claude Code; code nhạy cảm thêm `/security-and-hardening` | Graphify | `code-reviewer`, `security-auditor` |
| QA | `/test-driven-development`, `/accessibility-engineering` | `pnpm qa:suite --changed`, Playwright | `test-engineer` |
| Docs | viết: `/egm-draft`, `/egm-bootstrap` (README cạnh code); tìm chỗ lệch code: `/egm-drift-report` | `pnpm qa:docs`, `node scripts/docs/stale-docs.mjs --min 5` (doc nghi stale) | persona EGM |
| SEO | `/seo`, `/schema`, `/ai-seo` | không | không |

Điểm nghẽn hoặc câu hỏi do EGM sinh ra (finding của `/egm-review`, cổng chọn của `/egm-resolve`) phải kèm các phương án
và một phương án đề xuất; agent theo phương án đề xuất, chỉ hỏi owner khi đó là việc chỉ owner làm được.

Skill EGM đặt `disable-model-invocation`: agent không gọi được qua tool Skill. Owner gõ lệnh; khi owner không gõ, agent đọc
`SKILL.md` của skill đó trong `.claude/skills/` và làm theo từng bước.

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

## Stack AI và media

Owner chốt 2026-10-18. Công cụ tạo ảnh, video, nhạc nằm ở [Tạo media AI](../../design-system/ai-media.md#công-cụ).
AI agent của thread theo thứ tự fallback: Claude chính chủ, ChatGPT chính chủ, Claude trên kie.ai, ChatGPT trên kie.ai.
CMS hiện chưa gọi AI (owner 2026-12-05 cho phép về sau, [CMS](../designs/cms/cms.md)). Không ghi API key vào file trong repo,
log, prompt hay Library.

## API key

Quy ước owner chốt 2026-10-18:

- Repo secret GitHub là nơi lưu gốc mọi API key, mỗi key một tên viết hoa (`CLOUDFLARE_API_TOKEN`, `KIE_API_KEY`, ...).
- Máy chạy script ngoài Actions giữ bản sao cùng tên: PC là biến môi trường user (owner tự thêm), cloud là secret của cloud
  environment. Đổi key thì sửa repo secret trước, rồi bản sao.
- Script đọc key từ biến môi trường cùng tên. Agent không in, ghi log, commit hay chép giá trị key, không nhờ owner dán
  key vào chat.

## Chú thích thuật ngữ

- **Scope project**: cài trong thư mục project; **scope user**: thư mục người dùng mà mọi project thấy.
- **STDIO MCP**: MCP server giao tiếp qua standard input/output.
- **Pin**: version, commit hoặc hash bị khóa để tái lập.
- **Adopted**: commit nguồn skill đã chờ đủ 7 ngày, được phép cài.
- **Repo secret**: biến bí mật lưu trong GitHub repository, chỉ workflow GitHub Actions đọc được.
