// Antigravity budget (design 6.1, plan_notes 1 B4): what Antigravity loads up front for every skill and persona (name,
// path, description) should stay under 20k tokens. Estimate: frontmatter bytes / 4. Over the limit, skills are dropped
// from the .agents/ install in this order; EGM, the SEO skills and modern-web-guidance are never dropped. The plan's
// first candidate, impeccable commands, does not apply: .agents/ gets no commands.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { instructions } from '../hooks/ponytail-ultra.mjs';
import { frontmatterOf } from './skills.mjs';

export const LIMIT = 20000;
export const DROP_ORDER = ['ponytail-gain', 'ponytail-help', 'idea-refine', 'shipping-and-launch', 'deprecation-and-migration',
  'observability-and-instrumentation', 'constraint-driven-development'];
const PROTECTED = /^(egm-.*|seo|schema|ai-seo|modern-web-guidance|chrome-extensions)$/;

export const estimateTokens = (text) => Math.ceil(Buffer.byteLength(frontmatterOf(text) ?? '', 'utf8') / 4);

// entries: [{ name, tokens }]. Returns { dropped, total, over }.
export function trimToBudget(entries, limit = LIMIT) {
  let total = entries.reduce((sum, e) => sum + e.tokens, 0);
  const dropped = [];
  for (const name of DROP_ORDER) {
    if (total <= limit) break;
    const entry = entries.find((e) => e.name === name);
    if (!entry || PROTECTED.test(name)) continue;
    dropped.push(name);
    total -= entry.tokens;
  }
  return { dropped, total, over: total > limit };
}

// Estimate for the staged items of one install target: skills by SKILL.md, personas by their file.
export function budgetEntries(items, stage) {
  return items.filter((i) => i.kind === 'skill' || i.kind === 'agent').map((i) => ({
    name: i.name,
    kind: i.kind,
    tokens: estimateTokens(readFileSync(join(stage, i.kind === 'skill' ? `${i.to}/SKILL.md` : i.to), 'utf8')),
  }));
}

// Antigravity sends its guard no transcript, so the HK16 code-edit gate cannot see a read of the skill there; ponytail
// stays on at level ultra through an always-on rule: rules/ponytail.md, written from the staged SKILL.md the same way the Claude Code hook cuts it. A rule is
// loaded whole, so all its bytes count in the budget. Returns the budget entry, or null when ponytail is not staged.
export function writePonytailRule(stage) {
  const skill = join(stage, 'skills', 'ponytail', 'SKILL.md');
  if (!existsSync(skill)) return null;
  // Without a trigger Antigravity logs "Invalid rule trigger" and drops the file (seen 2026-12-22).
  const text = `---\ntrigger: always_on\n---\n\n${instructions([skill])}\n`;
  mkdirSync(join(stage, 'rules'), { recursive: true });
  writeFileSync(join(stage, 'rules', 'ponytail.md'), text);
  return { name: 'rules/ponytail.md', kind: 'rule', tokens: Math.ceil(Buffer.byteLength(text, 'utf8') / 4) };
}
