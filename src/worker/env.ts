// What the admin Worker reads from `env`, declared once: the bindings and [vars] of wrangler.toml and the secrets, names only.
// Types only. A variable is optional when a run may lack it (scripts/cms/wrangler.local.toml, tests, a secret not set yet).
export interface Env {
  DB: D1Database;
  MEDIA_ORIGINALS: R2Bucket;
  MEDIA_PUBLIC: R2Bucket;
  ASSETS: Fetcher;
  // The two site Workers, read by release.ts; `pnpm cms:dev` has neither.
  SITE_STAGING?: Fetcher;
  SITE_LIVE?: Fetcher;
  ADMIN_WRITE_LIMIT: RateLimit;
  ADMIN_UPLOAD_LIMIT: RateLimit;
  ADMIN_SEARCH_LIMIT: RateLimit;
  // Workers AI, for media-search only; `pnpm cms:dev` has none.
  AI?: Ai;
  // [vars]
  D1_DATABASE_ID?: string;
  ACCESS_POLICY_ID?: string;
  ADMIN_ORIGIN?: string;
  STAGING_ORIGIN_PUBLIC?: string;
  // Secrets
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  ACCESS_SERVICE_AUD?: string;
  ACCESS_API_TOKEN?: string;
  SERVICE_TOKEN_CLIENT_ID?: string;
  CMS_BOOTSTRAP_OWNER?: string;
  CF_ACCOUNT_ID?: string;
  D1_EXPORT_TOKEN?: string;
  GITHUB_ACTIONS_TOKEN?: string;
  // Dev login of `pnpm cms:dev` only (auth.ts).
  CMS_LOCAL_ADMIN_EMAIL?: string;
}

// Some tests call the Worker without a context.
export type Ctx = Pick<ExecutionContext, "waitUntil"> | undefined;
