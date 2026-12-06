// Shared rules of the session and Git hooks (docs/operations/hooks.md): which paths are site or CMS source and which are
// web files, the evidence each needs before a commit or push (HK5, HK10), and the message format. Only the hooks read
// these; scripts/docs/agents-rules.mjs keeps its own CI rules (plan_con_lai section 10, item 2). SOURCE and the message
// format live in the guard, which may run alone.
import { hookMessage, SOURCE } from '../pre-tool-guard.mjs';

export const message = hookMessage;
// Browser code: a change here needs a modern-web-guidance lookup first (HK10, design 7.4).
export const WEB = /^(src\/site\/|src\/admin\/|design-system\/components\/).+\.(html|css|m?js|tsx?)$|^tests\/(site|admin)\/.+\.m?js$/i;

// The evidence table (plan_notes 6, HK10): every changed file matching a row needs each evidence of that row.
export const EVIDENCE = [
  { path: SOURCE, needs: ['graphify', 'serena'] },
  { path: WEB, needs: ['web'] },
];
