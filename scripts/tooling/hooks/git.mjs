// Git helpers shared by the Git hook and its installer. Every git call runs in the folder it is given (a worktree).
import { execFileSync } from 'node:child_process';

export const ZERO = /^0+$/;
export const git = (cwd, args, timeout = 10000) => execFileSync('git', args, {
  cwd, encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024,
}).trim();
