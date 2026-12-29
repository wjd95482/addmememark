import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { main } from '../src/cli.js';
import { checkSite } from '../src/site.js';
import { createGate } from '../templates/expo/gate.js';

const PUB = '1234567890123456';
const IDS = [
  '--android-app-id', `ca-app-pub-${PUB}~1111111111`, '--ios-app-id', `ca-app-pub-${PUB}~2222222222`,
  '--android-banner', `ca-app-pub-${PUB}/3333333333`, '--ios-banner', `ca-app-pub-${PUB}/4444444444`,
];

function project(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'addmememark 테스트 '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  }
  const run = async (command, ...args) => {
    let text = '';
    const code = await main([command, '--dir', dir, '--json', ...args], (s) => (text += s));
    return { code, ...JSON.parse(text) };
  };
  return {
    dir,
    run,
    init: (...args) => run('init', ...args),
    read: (f) => fs.readFileSync(path.join(dir, f), 'utf8'),
    write: (f, s) => fs.writeFileSync(path.join(dir, f), s),
    has: (f) => fs.existsSync(path.join(dir, f)),
  };
}

const deps = { expo: '~58.0.0', 'react-native': '0.89.1', react: '19.2.0', 'react-native-google-mobile-ads': '^17.6.1', 'expo-build-properties': '*', 'expo-dev-client': '*' };
const expo = (extra = {}) => ({ 'package.json': { dependencies: deps }, 'app.json': { expo: { name: 'x', plugins: ['expo-router'] } }, 'App.js': '', ...extra });
const ids = (r) => r.issues.map((i) => i.id);
const errors = (r) => r.issues.filter((i) => i.level === 'error').map((i) => i.id);

test('expo: init without IDs is test mode with sample app IDs', async (t) => {
  const p = project(t, expo());
  const r = await p.init();
  assert.equal(r.platform, 'expo');
  const { plugins } = JSON.parse(p.read('app.json')).expo;
  assert.equal(plugins[0], 'expo-router');
  assert.match(plugins[1][1].androidAppId, /3940256099942544~/);
  assert.match(plugins[2][1].android.extraProguardRules, /consent_sdk/);
  assert.equal(JSON.parse(p.read('addmememark/config.json')).testMode, true);
  assert.equal(p.has('addmememark/app-ads.txt'), false);
  assert.equal(p.has('addmememark/index.d.ts'), false);
});

test('expo: rerun with IDs updates everything and is then idempotent', async (t) => {
  const p = project(t, expo());
  await p.init();
  await p.init(...IDS);
  const { plugins } = JSON.parse(p.read('app.json')).expo;
  assert.equal(plugins.length, 3);
  assert.equal(plugins[1][1].androidAppId, IDS[1]);
  assert.equal(JSON.parse(p.read('addmememark/config.json')).testMode, false);
  assert.equal(p.read('addmememark/app-ads.txt'), `google.com, pub-${PUB}, DIRECT, f08c47fec0942fa0\n`);
  assert.deepEqual((await p.init()).changes, []);
});

test('expo: existing plugin options and proguard rules survive', async (t) => {
  const plugins = [['expo-build-properties', { ios: { a: 1 }, android: { extraProguardRules: '-keep class x' } }]];
  const p = project(t, expo({ 'app.json': { expo: { plugins } } }));
  await p.init();
  const o = JSON.parse(p.read('app.json')).expo.plugins[0][1];
  assert.deepEqual(o.ios, { a: 1 });
  assert.match(o.android.extraProguardRules, /^-keep class x\n-keep class com\.google.*\n-keep class \* extends androidx\.room\.RoomDatabase/);
});

test('expo: edited code is kept unless forced', async (t) => {
  const p = project(t, expo());
  await p.init();
  p.write('addmememark/index.jsx', 'mine');
  const r = await p.init();
  assert.deepEqual(r.changes, [{ path: 'addmememark/index.jsx', action: 'keep' }]);
  assert.equal(p.read('addmememark/index.jsx'), 'mine');
  await p.init('--force');
  assert.notEqual(p.read('addmememark/index.jsx'), 'mine');
});

test('expo: dry run writes nothing; code config gives manual steps', async (t) => {
  const p = project(t, expo({ 'app.config.js': 'x' }));
  const r = await p.init('--dry-run');
  assert.ok(r.changes.length > 0);
  assert.equal(p.has('addmememark'), false);
  assert.match(r.manual[0], /app\.config\.js/);
});

test('expo: invalid IDs and old React Native are refused before writing', async (t) => {
  const p = project(t, expo());
  const r = await p.init('--android-app-id', IDS[5]);
  assert.equal(r.code, 1);
  assert.match(r.error, /android-app-id/);
  assert.equal(p.has('addmememark'), false);
  const old = project(t, expo({ 'package.json': { dependencies: { ...deps, 'react-native': '0.81.0' } } }));
  assert.match((await old.init()).error, /0\.86/);
});

test('expo: doctor passes a complete setup and reports broken ones', async (t) => {
  const good = "<AdsProvider><AdBanner/></AdsProvider>; showPrivacyOptions()";
  const p = project(t, expo({ 'App.js': good }));
  await p.init(...IDS);
  const r = await p.run('doctor');
  assert.deepEqual(errors(r), []);
  assert.equal(r.code, 0);

  p.write('App.js', '<Text>광고를 클릭해 주세요</Text>');
  const c = JSON.parse(p.read('addmememark/config.json'));
  c.ios.banner = 'ca-app-pub-9999999999999999/4444444444';
  c.android.banner = c.android.appId;
  c.interstitial.everyActions = 1;
  p.write('addmememark/config.json', JSON.stringify(c));
  const bad = await p.run('doctor');
  assert.equal(bad.code, 1);
  for (const id of ['publisher-mismatch', 'bad-unit-id', 'interstitial-frequency', 'no-provider']) assert.ok(errors(bad).includes(id), id);
  assert.match(bad.issues.find((i) => i.id === 'click-encouragement').message, /^App\.js:1/);
});

const WEB = ['--client', `ca-pub-${PUB}`, '--slot', '1234567890'];

test('html: static site', async (t) => {
  const p = project(t, { 'index.html': '<html><head></head><body><div data-addmememark="default"></div></body></html>', 'ads.txt': 'other.com, 1, DIRECT' });
  await p.init();
  assert.match(p.read('index.html'), /<script src="addmememark\/ads\.js" defer>/);
  await p.init(...WEB);
  assert.match(p.read('addmememark/ads.js'), new RegExp(`var CONFIG = \\{"client":"ca-pub-${PUB}","slots":\\{"default":"1234567890"\\}\\};`));
  assert.equal(p.read('ads.txt'), `other.com, 1, DIRECT\ngoogle.com, pub-${PUB}, DIRECT, f08c47fec0942fa0\n`);
  assert.equal(p.read('index.html').match(/google-adsense-account/g).length, 1);
  assert.deepEqual((await p.init()).changes, []);
  assert.equal((await p.run('doctor')).code, 0);
});

test('html: every page with an ad position gets the script', async (t) => {
  const page = '<html><body><div data-addmememark="default"></div></body></html>';
  const p = project(t, { 'index.html': '<html><head></head><body></body></html>', 'blog/post.html': page, 'plain.html': '<body></body>', 'node_modules/x/a.html': page });
  await p.init();
  assert.match(p.read('blog/post.html'), /<script src="\.\.\/addmememark\/ads\.js" defer>/);
  assert.equal(p.read('plain.html'), '<body></body>');
  assert.equal(p.read('node_modules/x/a.html'), page);
  assert.deepEqual((await p.init()).changes, []);

  p.write('new.html', page);
  assert.ok(errors(await p.run('doctor')).includes('missing-script'));
  await p.init();
  assert.ok(!errors(await p.run('doctor')).includes('missing-script'));
});

test('status: names one next step from nothing to earning', async (t) => {
  const p = project(t, expo());
  const next = async () => (await p.run('status', '--lang', 'ko')).next.join();
  assert.equal(await next(), 'setup');
  await p.init();
  assert.equal(await next(), 'place');
  p.write('App.js', '<AdsProvider><AdBanner/></AdsProvider>; showPrivacyOptions()');
  assert.equal(await next(), 'ids');
  await p.init(...IDS);
  assert.equal(await next(), 'pay,publish');
  const c = JSON.parse(p.read('addmememark/config.json'));
  c.testMode = true;
  p.write('addmememark/config.json', JSON.stringify(c));
  assert.equal(await next(), 'live');
  assert.equal((await p.run('status', '--lang', 'xx')).code, 1);

  const web = project(t, { 'index.html': '<html><head></head><body><div data-addmememark="default"></div></body></html>' });
  await web.init();
  assert.deepEqual((await web.run('status')).next, ['account']);
  await web.init(...WEB.slice(0, 2));
  assert.deepEqual((await web.run('status')).next, ['approval']);
  await web.init(...WEB);
  assert.deepEqual((await web.run('status')).next, ['pay', 'publish']);
  const f = project(t, flutter());
  await f.init();
  assert.deepEqual((await f.run('status')).next, ['place']);
});

test('site: checks the published ads.txt and page', async () => {
  const config = { client: `ca-pub-${PUB}`, slots: {} };
  const check = async (kind, c, pages, site = 'example.com/some/page') => {
    const found = [];
    const seen = [];
    await checkSite(kind, c, site, (_level, id) => found.push(id), async (url) => {
      seen.push(url);
      if (!(url in pages)) return new Response('', { status: 404 });
      return new Response(pages[url]);
    });
    return { found, seen };
  };
  const line = `google.com, pub-${PUB}, DIRECT, f08c47fec0942fa0`;
  assert.deepEqual((await check('html', config, { 'https://example.com/ads.txt': line, 'https://example.com': config.client })).found, []);
  assert.deepEqual((await check('react', config, { 'https://example.com/ads.txt': '<html>', 'https://example.com': '' })).found, ['live-ads-txt', 'live-code']);
  const app = await check('expo', { android: { appId: IDS[1] } }, {});
  assert.deepEqual(app, { found: ['live-ads-txt'], seen: ['https://example.com/app-ads.txt'] });
  assert.deepEqual((await check('html', { client: '' }, {})).found, ['site-no-id']);
  await assert.rejects(check('html', config, {}, 'nonsense'), /not a web address/);
});

test('react: vite and next', async (t) => {
  const vite = project(t, { 'package.json': { dependencies: { react: '19' }, devDependencies: { vite: '8' } }, 'index.html': '<head></head><body></body>', 'src/a.jsx': '<AdSlot/>', 'tsconfig.json': '{}' });
  await vite.init(...WEB);
  for (const f of ['src/addmememark/index.jsx', 'src/addmememark/index.d.ts', 'src/addmememark/config.json', 'public/ads.txt']) assert.ok(vite.has(f), f);
  assert.doesNotMatch(vite.read('index.html'), /ads\.js/);
  assert.deepEqual(errors(await vite.run('doctor')), []);

  const next = project(t, { 'package.json': { dependencies: { react: '19', next: '16' } } });
  assert.ok((await next.init(...WEB)).manual.some((m) => m.includes('app/layout')));
});

test('unsupported projects are explained', async (t) => {
  const cases = [
    [{ 'package.json': { devDependencies: { electron: '40' } }, 'index.html': '' }, /Desktop/],
    [{ 'package.json': { dependencies: { 'react-native': '0.89.0' } } }, /Bare/],
    [{}, /No supported project/],
    [{ 'package.json': '{oops' }, /not valid JSON/],
  ];
  for (const [files, message] of cases) assert.match((await project(t, files).init()).error, message);
  // The desktop ban cannot be bypassed.
  assert.match((await project(t, cases[0][0]).init('--platform', 'web')).error, /Desktop/);
});

test('gate: not at launch, not back to back', () => {
  let now = 0;
  const g = createGate({ everyActions: 1, minIntervalSeconds: 60 }, () => now);
  assert.equal(g.action(), false);
  assert.equal(g.action(), false); // Enough actions, but too soon after launch.
  now = 60_000;
  assert.equal(g.action(), true);
  g.shown();
  now = 200_000;
  assert.equal(g.action(), false); // everyActions is raised to 2.
  assert.equal(g.action(), true);
});

test('estimate', async () => {
  let text = '';
  const run = (...a) => main(['estimate', '--json', ...a], (s) => (text = s));
  await run('--dau', '1000', '--impressions', '5', '--ecpm-low', '1', '--ecpm-high', '3');
  assert.deepEqual(JSON.parse(text), { ok: true, monthlyImpressions: 150000, low: 150, high: 450 });
  assert.equal(await run('--dau', '1000'), 1);
  await run('--goal', '100', '--impressions', '5', '--ecpm-low', '1', '--ecpm-high', '2');
  assert.deepEqual(JSON.parse(text), { ok: true, goal: 100, dailyUsersBest: 334, dailyUsersWorst: 667 });
  assert.equal(await run('--goal', '100', '--impressions', '0', '--ecpm-low', '1', '--ecpm-high', '2'), 1);
});

test('expo: missing packages are listed, never installed', async (t) => {
  const p = project(t, expo({ 'package.json': { dependencies: { expo: '~58.0.0', 'react-native': '0.89.1' } } }));
  assert.match((await p.init()).next[0], /npx expo install react-native-google-mobile-ads/);
});

test('plugin skill matches AGENTS.md and runs the bundled copy', () => {
  const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const run = 'node "${CLAUDE_PLUGIN_ROOT}/cli/addmememark.js"';
  assert.ok(read('skills/addmememark/SKILL.md').endsWith(read('AGENTS.md').replaceAll('npx addmememark', run)));
  assert.equal(JSON.parse(read('package.json')).version, JSON.parse(read('.claude-plugin/plugin.json')).version);
});

const flutter = () => ({
  'pubspec.yaml': 'name: x\ndependencies:\n  flutter:\n    sdk: flutter\n',
  'lib/main.dart': 'void main() {}',
  'android/app/src/main/AndroidManifest.xml': '<manifest>\n    <application android:label="x">\n        <activity/>\n    </application>\n</manifest>\n',
  'ios/Runner/Info.plist': '<plist version="1.0">\n<dict>\n\t<key>A</key>\n\t<dict>\n\t</dict>\n</dict>\n</plist>\n',
});

test('flutter: native files and config, then idempotent', async (t) => {
  const p = project(t, flutter());
  const first = await p.init();
  assert.equal(first.platform, 'flutter');
  assert.match(first.next[0], /flutter pub add google_mobile_ads/);
  assert.match(p.read('android/app/src/main/AndroidManifest.xml'), /APPLICATION_ID" android:value="ca-app-pub-3940256099942544~3347511713"\/>\n[\s\S]*<\/application>/);
  await p.init(...IDS);
  const manifest = p.read('android/app/src/main/AndroidManifest.xml');
  assert.equal(manifest.match(/APPLICATION_ID/g).length, 1);
  assert.ok(manifest.includes(IDS[1]));
  assert.match(p.read('ios/Runner/Info.plist'), new RegExp(IDS[3] + '</string>\\n\\t<key>GADDelayAppMeasurementInit</key>\\n\\t<true/>\\n</dict>\\n</plist>'));
  assert.match(p.read('lib/addmememark/config.dart'), /"testMode": false/);
  assert.match(p.read('android/app/proguard-rules.pro'), /RoomDatabase \{ void <init>\(\); \}\n$/);
  assert.deepEqual((await p.init()).changes, []);
});

test('flutter: doctor', async (t) => {
  const p = project(t, flutter());
  await p.init(...IDS);
  assert.deepEqual(errors(await p.run('doctor')).sort(), ['missing-package', 'not-started']);
  p.write('pubspec.yaml', p.read('pubspec.yaml') + '  google_mobile_ads: ^9.3.0\n');
  p.write('lib/main.dart', 'void main() { runApp(x); Ads.instance.start(); AdBanner(); }');
  assert.deepEqual(errors(await p.run('doctor')), []);
  p.write('ios/Runner/Info.plist', '<dict></dict>');
  p.write('android/app/proguard-rules.pro', '');
  assert.deepEqual(errors(await p.run('doctor')), ['missing-proguard', 'missing-app-id']);
});

test('doctor: finds secret AI keys without printing them', async (t) => {
  const key = 'sk-' + 'proj-' + 'aB3'.repeat(12);
  const p = project(t, expo({ 'App.js': `const a = 'sk-loading-spinner-container-large';\nconst k = '${key}';` }));
  await p.init();
  const r = await p.run('doctor');
  const hits = r.issues.filter((i) => i.id === 'exposed-key');
  assert.equal(hits.length, 1);
  assert.match(hits[0].message, /^App\.js:2 /);
  assert.ok(!JSON.stringify(r).includes(key));
  assert.equal(r.code, 1);
});

test('remember: notes are added on request, updated in place and removable', async (t) => {
  const mine = '# My rules\r\n\r\nUse tabs.\r\n';
  const p = project(t, expo({ 'AGENTS.md': mine }));
  assert.match((await p.run('remember')).error, /not set up/);
  const first = await p.init();
  assert.ok(first.next.some((s) => s.includes('remember')));
  assert.equal(p.read('AGENTS.md'), mine, 'init never touches it');

  assert.equal((await p.run('remember', '--dry-run')).changes.length, 2);
  assert.equal(p.has('CLAUDE.md'), false);
  assert.deepEqual((await p.run('remember')).changes, [{ path: 'AGENTS.md', action: 'update' }, { path: 'CLAUDE.md', action: 'create' }]);
  assert.ok(p.read('AGENTS.md').startsWith(mine));
  assert.doesNotMatch(p.read('AGENTS.md'), /[^\r]\n/);
  assert.match(p.read('CLAUDE.md'), /npx addmememark init/);
  assert.equal(p.has('GEMINI.md'), false);
  assert.deepEqual((await p.run('remember')).changes, []);
  assert.ok(!(await p.init()).next.some((s) => s.includes('remember')));

  p.write('AGENTS.md', p.read('AGENTS.md') + 'Below.\r\n');
  await p.run('remember', '--undo');
  assert.equal(p.read('AGENTS.md'), mine + 'Below.\r\n');
  assert.equal(p.has('CLAUDE.md'), false);
});

test('remember: skips a CLAUDE.md that imports AGENTS.md and refuses a broken note', async (t) => {
  const p = project(t, expo({ 'CLAUDE.md': '@AGENTS.md\n', 'GEMINI.md': 'g' }));
  await p.init();
  assert.deepEqual((await p.run('remember')).changes.map((c) => c.path), ['AGENTS.md', 'GEMINI.md']);
  p.write('AGENTS.md', '<!-- addmememark:start -->\nmine');
  assert.match((await p.run('remember', '--undo')).error, /by hand/);
  assert.equal(p.read('AGENTS.md'), '<!-- addmememark:start -->\nmine');
});

const KEY = 'sk-' + 'proj-' + 'aB3'.repeat(12);

test('launch-check: expo without ads', async (t) => {
  const p = project(t, expo({
    'App.js': "fetch('http://localhost:3000');\nauth.signUp({});\n<Text>이 기능은 준비 중입니다</Text>",
    'App.test.js': "fetch('http://localhost:3000')",
    'app.json': { expo: { android: { package: 'com.anonymous.app', permissions: ['android.permission.CAMERA', 'INTERNET'] } } },
    '.env': `EXPO_PUBLIC_AI=${KEY}\nSERVER_AI=${KEY}\n`, '.git/HEAD': 'x', '.gitignore': '.env*.local\n',
  }));
  const r = await p.run('launch-check');
  assert.equal(r.code, 1);
  assert.deepEqual(errors(r), ['exposed-key', 'sample-app-name-id']);
  assert.deepEqual(r.issues.filter((i) => i.level === 'warn').map((i) => i.id), ['local-address', 'unfinished-text', 'no-privacy-policy', 'no-account-deletion', 'env-not-ignored', 'no-icon', 'no-version']);
  const text = JSON.stringify(r);
  assert.ok(!text.includes(KEY) && !text.includes('App.test.js') && !text.includes('INTERNET'));
  assert.match(text, /CAMERA/);
});

test('launch-check: a finished expo app with ads has no errors or warnings of its own', async (t) => {
  const p = project(t, expo({
    'App.js': "<AdsProvider><AdBanner/></AdsProvider>; showPrivacyOptions(); link('https://x.com/privacy'); auth.signUp({}); deleteAccount()",
    'app.json': { expo: { version: '1.0.0', icon: './i.png', android: { package: 'com.kim.app' } } },
  }));
  await p.init(...IDS);
  const [r, d] = [await p.run('launch-check'), await p.run('doctor')];
  assert.equal(r.code, 0);
  assert.deepEqual(r.issues.filter((i) => i.level !== 'manual'), d.issues.filter((i) => i.level !== 'manual'));
});

test('launch-check: flutter sample name, debug signing and bundled .env', async (t) => {
  const p = project(t, {
    'pubspec.yaml': 'dependencies:\n  flutter:\n    sdk: flutter\nflutter:\n  assets:\n    - .env\n', '.env': `AI=${KEY}`, 'lib/main.dart': '// privacy',
    'android/app/build.gradle.kts': 'defaultConfig {\n  applicationId = "com.example.app"\n}\nrelease {\n  signingConfig = signingConfigs.getByName("debug")\n}',
  });
  assert.deepEqual(errors(await p.run('launch-check')), ['exposed-key', 'sample-app-name-id', 'debug-signing']);
  p.write('android/app/build.gradle.kts', 'applicationId = "com.kim.app"\n// signingConfig = signingConfigs.getByName("debug")\nsigningConfig = signingConfigs.getByName("release")');
  assert.deepEqual(errors(await p.run('launch-check')), ['exposed-key']);
});

test('launch-check: web page basics', async (t) => {
  const p = project(t, { 'index.html': '<html><head><title>Vite + React</title></head><body>privacy</body></html>' });
  assert.deepEqual(ids(await p.run('launch-check')), ['default-title', 'no-description', 'no-viewport']);
  p.write('index.html', '<head><title>Vitamin diary</title><meta name="description" content="x"><meta name="viewport" content="x"></head>privacy');
  assert.deepEqual(ids(await p.run('launch-check')), []);
});

test('launch-check: open database rules and keys of other services', async (t) => {
  const jwt = (role) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ iss: 'supabase', role })).toString('base64url')}.sig`;
  const p = project(t, expo({ 'App.js': `// privacy\nconst a = '${jwt('anon')}';\nconst b = '${jwt('service_role')}';\nconst c = '${'sk_' + 'live_' + 'a1'.repeat(12)}';`, 'firestore.rules': '// allow write;\nallow read: if true;\nallow write: if request.auth != null;' }));
  const at = (r, id) => r.issues.filter((i) => i.id === id).map((i) => i.message.split(' ')[0]);
  const r = await p.run('launch-check');
  assert.deepEqual(at(r, 'exposed-key'), ['App.js:3', 'App.js:4']);
  assert.deepEqual(at(r, 'open-database'), []);
  for (const rule of ['allow read, write: if true;', 'allow write;', 'allow read, write: if request.time < timestamp.date(2027, 1, 1);']) {
    p.write('firestore.rules', rule);
    assert.deepEqual(at(await p.run('launch-check'), 'open-database'), ['firestore.rules'], rule);
  }
});
