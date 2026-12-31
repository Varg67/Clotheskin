// The files that Kindroid needs of Clotheskin 2, as a commit on GitHub has them. A path is that of the Workshop project: v2/
// is left out of it, because Clotheskin 2 is an app of its own.
import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';

const git = (...args) => execFileSync('git', args, { cwd: import.meta.dirname });

/** The full name of a commit. It must be on GitHub, where the Workshop agent reads the files. */
export function onGitHub(name) {
  const commit = git('rev-parse', '--verify', '--end-of-options', `${name}^{commit}`).toString().trim();
  if (!git('branch', '-r', '--contains', commit).toString().trim()) throw new Error(`${commit} is not on GitHub yet: push it first.`);
  return commit;
}

/** The address of a path in a commit. */
export const addressOf = (commit, path) => `https://raw.githubusercontent.com/Varg67/Clotheskin/${commit}/v2/${path}`;

/** The app in a commit: the contents of each of its files, by path. The run is followed by its imports and the panel by its links. */
export function filesOf(commit) {
  const files = new Map();
  const add = (path) => files.set(path, git('cat-file', 'blob', `${commit}:v2/${path}`));
  const addAll = (path, link) => {
    if (files.has(path)) return;
    add(path);
    for (const [, to] of files.get(path).toString().matchAll(link)) addAll(posix.join(posix.dirname(path), to), link);
  };
  ['kin.json', 'package.json'].forEach(add);
  addAll('main.js', / from '(\.[^']+)';/g);
  addAll('screen/index.html', /(?:href|src)="(\.[^"]+)"/g);
  return files;
}
