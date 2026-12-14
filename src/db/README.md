# src/db

## Overview

Gom phần lược đồ dữ liệu của CMS. Hiện chỉ có thư mục `migrations`. Spec sở hữu: [cms-data.md](../../docs/designs/cms/cms-data.md). Cơ sở dữ liệu D1 được khai báo trong `wrangler.toml` (binding `DB`), không có code chạy trong thư mục này.

## Subdirectories & Boundaries

- migrations: [./migrations/README.md](./migrations/README.md) - các file SQL đánh số tạo lược đồ D1 của CMS.
