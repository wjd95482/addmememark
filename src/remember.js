import fs from 'node:fs';
import path from 'node:path';
import { Changes, UserError, readText } from './project.js';

const START = '<!-- addmememark:start -->';
const END = '<!-- addmememark:end -->';
const BLOCK = /(?:\r?\n)*<!-- addmememark:start -->[\s\S]*?<!-- addmememark:end -->(?:\r?\n)?/;

const note = (dir) => `${START}
## Ads

The ads in this project were set up with addmememark. The code is in \`${dir}/\`.
When the user asks to add, move, fix or check ads ("add ads", "광고 붙여줘"), use it instead of writing new ad code:

- \`npx addmememark init --json\` prints how to place ads. It is safe to run again.
- \`npx addmememark doctor --json\` checks the result. Fix every \`error\`.
- \`npx addmememark status\` shows the user's next step.
${END}`;

// Claude Code reads CLAUDE.md, most other agents read AGENTS.md. GEMINI.md is only used when it exists.
const FILES = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md'];

export const isRemembered = (root) => FILES.some((f) => readText(path.join(root, f))?.includes(START));

/** Only runs when the user asked for it: these files belong to them. Text outside the block is never changed. */
export function remember(project, { undo, dryRun } = {}) {
  const changes = new Changes(project.root);
  const removed = [];
  for (const file of FILES) {
    const before = changes.read(file);
    if (before?.includes(START) && !BLOCK.test(before)) throw new UserError(`${file} has "${START}" without "${END}". Remove that note by hand, then run this again.`);
    if (undo) {
      if (!before?.includes(START)) continue;
      const m = BLOCK.exec(before);
      const [head, tail] = [before.slice(0, m.index), before.slice(m.index + m[0].length)];
      const eol = before.includes('\r\n') ? '\r\n' : '\n';
      const after = head && head + eol + tail;
      if ((after || tail).trim()) changes.write(file, after || tail.replace(/^(\r?\n)+/, ''));
      else removed.push(file);
      continue;
    }
    if (file === 'GEMINI.md' && before === null) continue;
    if (file === 'CLAUDE.md' && /^@(\.\/)?AGENTS\.md\s*$/m.test(before ?? '')) continue;
    const eol = before?.includes('\r\n') ? '\r\n' : '\n';
    const block = note(project.dir).replaceAll('\n', eol);
    if (before?.includes(START)) {
      const at = before.indexOf(START);
      changes.write(file, before.slice(0, at) + block + before.slice(before.indexOf(END, at) + END.length));
    } else {
      const head = (before ?? '').replace(/(\r?\n)+$/, '');
      changes.write(file, (head && head + eol + eol) + block + eol);
    }
  }
  if (!dryRun) {
    changes.commit();
    for (const file of removed) fs.rmSync(path.join(project.root, file));
  }
  return { ok: true, dryRun: Boolean(dryRun), changes: [...changes.list, ...removed.map((f) => ({ path: f, action: 'delete' }))] };
}
