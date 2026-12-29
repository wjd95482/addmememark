import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { doctor } from './doctor.js';
import { estimate, usersForGoal } from './estimate.js';
import { init } from './init.js';
import { launchCheck } from './launch.js';
import { UserError, detect } from './project.js';
import { isRemembered, remember } from './remember.js';
import { checkSite } from './site.js';
import { printStatus, readConfig, status } from './status.js';

const HELP = `addmememark - add ads to an Expo or Flutter app, or a website

Usage
  npx addmememark init       Set up ads. Without IDs you get test ads. Safe to run again.
  npx addmememark status     Show what is done and the one thing to do next.
  npx addmememark doctor     Check setup and ad policy. Exits with 1 on errors.
  npx addmememark launch-check  Find common mistakes before you publish. Works without ads too.
  npx addmememark remember   Leave a note in AGENTS.md and CLAUDE.md, so any AI knows this project uses addmememark.
  npx addmememark estimate   Estimate monthly revenue, or the users a goal takes, from your own numbers.

Common options
  --dir <path>          Project root (default: current folder)
  --json                Machine-readable output

init
  --platform <expo|flutter|web>  Only needed when detection picks the wrong one
  --dry-run             Show changes without writing
  --force               Overwrite generated files you edited
  Apps:  --android-app-id --android-banner --android-interstitial --android-rewarded
         --ios-app-id     --ios-banner     --ios-interstitial     --ios-rewarded
  Web:   --client ca-pub-...  --slot <number>

status
  --lang <en|ko>        Default: your system language

doctor
  --site <address>      Also check ads.txt on your published site (the only option that goes online)

remember
  --undo                Remove the note
  --dry-run             Show changes without writing

estimate
  --goal <per month>    Use instead of --dau: how many daily users that takes
  --dau <n> --impressions <per user per day> --ecpm-low <n> --ecpm-high <n> [--fill-rate 0..1]

Your ad IDs stay in your project. addmememark takes no share and sends no data anywhere.`;

const str = { type: 'string' };
const bool = { type: 'boolean' };
const common = { dir: str, json: bool };
const OPTIONS = {
  init: {
    ...common, platform: str, 'dry-run': bool, force: bool, client: str, slot: str,
    ...Object.fromEntries(['android', 'ios'].flatMap((os) => ['app-id', 'banner', 'interstitial', 'rewarded'].map((k) => [`${os}-${k}`, str]))),
  },
  doctor: { ...common, platform: str, site: str },
  status: { ...common, platform: str, lang: str },
  'launch-check': { ...common, platform: str },
  remember: { ...common, platform: str, undo: bool, 'dry-run': bool },
  estimate: { json: bool, dau: str, goal: str, impressions: str, 'ecpm-low': str, 'ecpm-high': str, 'fill-rate': str },
};

// Messages say "npx addmememark". When run from the plugin or a clone, print a command that
// runs this same copy, so nobody fetches a package by that name by accident.
const SELF =
  process.env.npm_command === 'exec'
    ? 'npx addmememark'
    : `node "${fileURLToPath(new URL('../cli/addmememark.js', import.meta.url)).replaceAll('\\', '/')}"`;

export async function main(argv, print = console.log, printError = console.error) {
  const self = argv.includes('--json') ? JSON.stringify(SELF).slice(1, -1) : SELF;
  const out = (text) => print(text.replaceAll('npx addmememark', self));
  const err = (text) => printError(text.replaceAll('npx addmememark', self));
  const [command, ...rest] = argv;
  const json = argv.includes('--json');
  if (!command || ['help', '--help', '-h'].includes(command) || rest.includes('--help')) {
    out(HELP);
    return 0;
  }
  try {
    if (!Object.hasOwn(OPTIONS, command)) throw new UserError(`Unknown command "${command}". Run: npx addmememark --help`);
    let o;
    try {
      o = parseArgs({ args: rest, options: OPTIONS[command] }).values;
    } catch (e) {
      throw new UserError(e.message);
    }

    if (command === 'estimate') {
      const num = (k) => (o[k] === undefined || o[k].trim() === '' ? NaN : Number(o[k]));
      if (o.goal !== undefined) {
        if (o.dau !== undefined) throw new UserError('Use --goal or --dau, not both.');
        const g = usersForGoal({
          goal: num('goal'), impressions: num('impressions'), ecpmLow: num('ecpm-low'), ecpmHigh: num('ecpm-high'),
          ...(o['fill-rate'] !== undefined && { fillRate: num('fill-rate') }),
        });
        out(json ? JSON.stringify({ ok: true, ...g }) : `${g.goal.toLocaleString('en-US')} per month takes about ${g.dailyUsersBest.toLocaleString('en-US')} - ${g.dailyUsersWorst.toLocaleString('en-US')} daily users with these numbers.\nThis is an estimate, not a promise.`);
        return 0;
      }
      const r = estimate({
        dau: num('dau'), impressions: num('impressions'), ecpmLow: num('ecpm-low'), ecpmHigh: num('ecpm-high'),
        ...(o['fill-rate'] !== undefined && { fillRate: num('fill-rate') }),
      });
      out(json ? JSON.stringify({ ok: true, ...r }) : `About ${r.low.toLocaleString('en-US')} - ${r.high.toLocaleString('en-US')} per month, in the currency of your eCPM (${r.monthlyImpressions.toLocaleString('en-US')} impressions).\nThis is an estimate, not a promise.`);
      return 0;
    }

    if (o.platform && !['expo', 'flutter', 'web'].includes(o.platform)) throw new UserError('--platform must be "expo", "flutter" or "web".');
    const project = detect(path.resolve(o.dir ?? '.'), o.platform);
    if (command === 'init') {
      const r = init(project, o);
      if (!isRemembered(project.root)) r.next.push('Optional, ask the user first: "npx addmememark remember" leaves a note in AGENTS.md and CLAUDE.md, so that "add ads" is enough next time, in any AI tool.');
      out(json ? JSON.stringify(r) : printInit(r));
      return 0;
    }
    if (command === 'status') {
      if (o.lang && !['en', 'ko'].includes(o.lang)) throw new UserError('--lang must be "en" or "ko".');
      const lang = o.lang ?? (/^ko/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? 'ko' : 'en');
      const r = status(project, lang);
      out(json ? JSON.stringify(r) : printStatus(r, lang));
      return 0;
    }
    if (command === 'remember') {
      if (!o.undo && !readConfig(project)) throw new UserError('addmememark is not set up here. Run: npx addmememark init');
      const r = remember(project, { undo: o.undo, dryRun: o['dry-run'] });
      out(json ? JSON.stringify(r) : r.changes.length ? `${r.dryRun ? 'Dry run, nothing written' : 'Done'}\n${section('Files', r.changes.map((c) => `${c.action} ${c.path}`))}` : 'Nothing to change.');
      return 0;
    }
    const r = command === 'launch-check' ? launchCheck(project) : doctor(project);
    if (o.site !== undefined) {
      await checkSite(project.kind, readConfig(project), o.site, (level, id, message, fix) => r.issues.push({ level, id, message, fix }));
      r.ok = !r.issues.some((i) => i.level === 'error');
    }
    out(json ? JSON.stringify(r) : printDoctor(r));
    return r.ok ? 0 : 1;
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    if (json) out(JSON.stringify({ ok: false, error: e.message }));
    else err(`Error: ${e.message}`);
    return 1;
  }
}

const section = (title, items) => (items.length ? `\n${title}\n${items.map((s) => `  - ${s}`).join('\n')}\n` : '');

function printInit(r) {
  const notes = { keep: ' (you edited it; --force overwrites)' };
  return (
    `${r.dryRun ? 'Dry run, nothing written' : 'Ads set up'} (${r.platform})\n` +
    section('Files', r.changes.map((c) => `${c.action} ${c.path}${notes[c.action] ?? ''}`)) +
    section('Use it', r.usage) +
    section('Next', r.next) +
    section('Only you can do these', r.manual)
  );
}

function printDoctor(r) {
  const of = (level) => r.issues.filter((i) => i.level === level).map((i) => `[${i.id}] ${i.message}\n    Fix: ${i.fix}`);
  return (
    `${r.ok ? 'No errors found' : 'Errors found'} (${r.platform})\n` +
    section('Errors', of('error')) +
    section('Before release', of('warn')) +
    section('Check by hand', of('manual')) +
    '\nThis catches common mistakes. It does not guarantee approval by Google or a store.'
  );
}
