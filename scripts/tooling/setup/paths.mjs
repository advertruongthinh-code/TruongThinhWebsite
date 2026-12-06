// Path checks shared by the install (skills.mjs) and the backup (backup.mjs): never write through a link that leads out
// of the folder a write belongs to.
import { existsSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';

export const inside = (path, dir) => {
  const rel = relative(resolve(dir), resolve(path));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

// The path with every link on the way resolved, including the last part when it exists: the nearest existing folder is
// resolved by the system and the missing rest appended, so a path that does not exist yet still shows where a write lands.
export function realPath(path) {
  let existing = resolve(path);
  const rest = [];
  while (!existsSync(existing)) {
    const up = dirname(existing);
    if (up === existing) break;
    rest.unshift(basename(existing));
    existing = up;
  }
  return join(existsSync(existing) ? realpathSync.native(existing) : existing, ...rest);
}
