// HK12 (Q3 answered (a) 2026-12-06, J2 replaced by "memory tiếng Anh"): Claude project memory under
// ~/.claude/projects/<project>/memory/ is written in English. New text with Vietnamese letters outside "...", `...` or a
// `>` quote line or a fenced block is blocked; owner quotes, UI strings and names stay in Vietnamese inside those.
import { fences } from '../stop-gate.mjs';
import { message } from './rules.mjs';

export const MEMORY_FILE = /[\\/]\.claude[\\/]projects[\\/][^\\/]+[\\/]memory[\\/]/i;
// Letters only Vietnamese uses among the languages written here: the hook letters, đ, and the tone marks on vowels.
const VIETNAMESE = /[ăâđêôơưàáạảãầấậẩẫằắặẳẵèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/iu;
export const MESSAGES = { vietnamese: 'Blocked HK12 memory: memory is written in English' };

// The text the call writes: Write content, Edit new_string, MultiEdit edits[].new_string.
function newText(input) {
  if (typeof input?.content === 'string') return input.content;
  if (typeof input?.new_string === 'string') return input.new_string;
  return Array.isArray(input?.edits) ? input.edits.map((e) => String(e?.new_string ?? '')).join('\n') : '';
}

// The text without fenced blocks, quote lines, inline code and double-quoted spans (straight or curly quotes).
function unquoted(text) {
  const lines = text.split(/\r?\n/);
  // Closed blocks only: an unclosed fence runs to the end and would exempt everything after it.
  for (const { start, end } of fences(text)) if (end < lines.length) lines.fill('', start, end + 1);
  return lines.filter((line) => !/^\s*>/.test(line)).join('\n')
    .replace(/`[^`\n]*`/g, '').replace(/"[^"\n]*"/g, '').replace(/“[^”\n]*”/g, '');
}

export function memoryVerdict(payload) {
  const input = payload?.tool_input ?? {};
  if (!/^(Write|Edit|MultiEdit)$/.test(String(payload?.tool_name ?? ''))) return null;
  if (!MEMORY_FILE.test(String(input.file_path ?? ''))) return null;
  const hit = VIETNAMESE.exec(unquoted(newText(input).normalize('NFC')));
  return hit ? message('HK12', MESSAGES.vietnamese,
    `Found "${hit[0]}" outside quotes. Write it in English; keep owner quotes, UI strings and names inside "...", \`...\` or a > line`) : null;
}
