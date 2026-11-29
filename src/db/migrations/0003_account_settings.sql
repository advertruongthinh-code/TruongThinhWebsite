-- Account sessions, settings and server drafts (docs/specs/cms-account.md). Adds tables only, so a rolled-back Worker still runs.
-- Times are Unix seconds, comparable with the Access JWT iat. No foreign keys: the dev login and test emails have no accounts row.

CREATE TABLE account_session (
  email TEXT PRIMARY KEY CHECK (email = lower(email)),
  signed_out_before INTEGER,
  revoke_pending INTEGER NOT NULL DEFAULT 0 CHECK (revoke_pending IN (0, 1)),
  active_client TEXT CHECK (active_client IS NULL OR length(active_client) = 36),
  active_at INTEGER
) STRICT;

CREATE TABLE account_prefs (
  email TEXT PRIMARY KEY CHECK (email = lower(email)),
  theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system')),
  workspace TEXT CHECK (workspace IS NULL OR (json_valid(workspace) AND length(workspace) <= 48000)),
  layouts TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(layouts) AND json_type(layouts) = 'array' AND length(layouts) <= 40000)
) STRICT;

CREATE TABLE drafts (
  email TEXT NOT NULL CHECK (email = lower(email)),
  type TEXT NOT NULL,
  id TEXT NOT NULL,
  base_version INTEGER NOT NULL,
  rev INTEGER NOT NULL CHECK (rev >= 1),
  changes INTEGER NOT NULL CHECK (changes >= 0),
  body TEXT NOT NULL CHECK (json_valid(body) AND json_type(body) = 'object'),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (email, type, id)
) STRICT;
