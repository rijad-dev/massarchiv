// Echte Git-Ordner für die Update-Tests: ein „GitHub“ und ein Klon davon.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export function git(cwd, ...args) {
  return execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

export function commit(cwd, title, files) {
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(cwd, name), text);
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-q', '-m', title);
  return git(cwd, 'rev-parse', 'HEAD');
}

export function createRepos() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'massarchiv-update-'));
  const remote = path.join(tmp, 'github');
  const root = path.join(tmp, 'app');
  fs.mkdirSync(remote);
  git(remote, 'init', '-q', '-b', 'main');
  const first = commit(remote, 'Grundstock', { 'app.js': 'eins\n', 'package.json': '{}\n', 'package-lock.json': '{}\n' });
  git(tmp, 'clone', '-q', remote, root);
  return { tmp, remote, root, first, cleanup: () => fs.rmSync(tmp, { recursive: true, force: true }) };
}
