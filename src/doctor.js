import fs from 'node:fs';
import path from 'node:path';
import { checkFlutter } from './flutter.js';
import { hasAdsTxtEntry, isClient, isSlot, publisherOf } from './ids.js';
import { isOldReactNative, minVersion, readWebConfig } from './init.js';
import { checkMobileConfig } from './mobile.js';
import { UserError, readJson, readText } from './project.js';

const LIB = 'react-native-google-mobile-ads';
const ADSENSE_POLICY = 'https://support.google.com/adsense/answer/48182';

/**
 * level: 'error' = broken or a likely policy violation, 'warn' = fix before release,
 * 'manual' = cannot be checked from the code.
 */
export function doctor(project) {
  const issues = [];
  const add = (level, id, message, fix) => issues.push({ level, id, message, fix });
  const read = (f) => readText(path.join(project.root, f));
  const source = scanSource(project.root, project.dir);

  const check = { expo: checkExpo, flutter: checkFlutter }[project.kind] ?? checkWeb;
  check(project, add, read, source);

  for (const hit of source.clickBait) {
    add('warn', 'click-encouragement', `${hit} may ask users to click ads.`, `Remove it if so. Accounts get suspended for this: ${ADSENSE_POLICY}`);
  }
  return { ok: !issues.some((i) => i.level === 'error'), platform: project.kind, issues };
}

function checkExpo(project, add, read, source) {
  const config = readJson(path.join(project.root, project.dir, 'config.json'));
  if (!config) throw new UserError('addmememark is not set up here. Run: npx addmememark init');

  const lib = project.deps[LIB];
  if (!lib) add('error', 'missing-package', `${LIB} is not installed.`, `npx expo install ${LIB} expo-build-properties expo-dev-client`);
  else if ((minVersion(lib)?.[0] ?? 17) < 17) add('error', 'old-package', `${LIB} ${lib} is too old for the generated code.`, `npx expo install ${LIB}@latest`);
  if (isOldReactNative(project.deps['react-native'])) add('error', 'old-react-native', 'React Native 0.86 or newer is required.', 'Upgrade the Expo SDK.');

  checkMobileConfig(config, `${project.dir}/config.json`, `${project.dir}/app-ads.txt`, add);

  const appJson = readJson(path.join(project.root, 'app.json'));
  if (read('app.config.js') !== null || read('app.config.ts') !== null) {
    add('manual', 'dynamic-config', 'Your Expo config is code, so it was not checked.', `Run "npx expo config --type prebuild" and confirm ${LIB} has androidAppId and iosAppId.`);
  } else {
    const plugin = appJson?.expo?.plugins?.find((p) => (Array.isArray(p) ? p[0] : p) === LIB);
    const o = Array.isArray(plugin) ? plugin[1] ?? {} : {};
    if (!o.androidAppId || !o.iosAppId) add('error', 'missing-plugin', `app.json has no ${LIB} plugin with both app IDs. The app crashes at launch.`, 'npx addmememark init');
    if (!JSON.stringify(appJson?.expo?.plugins ?? []).includes('androidx.room.RoomDatabase')) {
      add('error', 'missing-proguard', 'Release builds with code shrinking crash at launch: a keep rule is missing in app.json.', 'npx addmememark init');
    }
    for (const os of ['android', 'ios']) {
      const own = config[os]?.appId;
      if (own && o[`${os}AppId`] && o[`${os}AppId`] !== own) add('error', 'app-id-mismatch', `The ${os} app ID differs between app.json and ${project.dir}/config.json.`, 'npx addmememark init');
    }
    if (o.iosAppId && !o.userTrackingUsageDescription) add('warn', 'ios-tracking-text', 'iOS shows no tracking prompt without userTrackingUsageDescription.', `Add it to the ${LIB} options in app.json, in the language of your users.`);
  }

  if (!source.has('AdsProvider')) add('error', 'no-provider', 'AdsProvider is not used, so no ad can load.', 'Wrap the root component in <AdsProvider>.');
  else if (!['AdBanner', 'useInterstitial', 'useRewarded'].some(source.has)) add('warn', 'no-ads-placed', 'No ad is placed in the app yet.', 'Use <AdBanner />, useInterstitial() or useRewarded().');
  if (!source.has('showPrivacyOptions')) add('warn', 'no-privacy-button', 'Users who must be able to change consent have no way to do it.', 'In settings, show a button calling showPrivacyOptions when privacyOptionsRequired is true.');
}

function checkWeb(project, add, read, source) {
  const config = readWebConfig(project, read);
  if (!config) throw new UserError('addmememark is not set up here. Run: npx addmememark init');

  if (!config.client) add('warn', 'no-client', 'No AdSense publisher ID, so no live ads show.', 'npx addmememark init --client ca-pub-...');
  else if (!isClient(config.client)) add('error', 'bad-client', `"${config.client}" is not a valid AdSense ID.`, 'It looks like ca-pub- followed by 16 digits.');
  else {
    const file = path.posix.join(project.publicDir, 'ads.txt');
    if (!hasAdsTxtEntry(read(file) ?? '', publisherOf(config.client))) add('error', 'ads-txt', `${file} does not list your publisher ID.`, 'npx addmememark init');
  }
  const slots = Object.entries(config.slots ?? {});
  for (const [name, slot] of slots) {
    if (!slot) add('warn', 'no-slot', `Slot "${name}" has no ad unit number, so it stays empty.`, 'npx addmememark init --slot <number>');
    else if (!isSlot(slot)) add('error', 'bad-slot', `Slot "${name}" must be digits only.`, 'Copy data-ad-slot from the AdSense ad unit code.');
  }
  if (!source.has(project.kind === 'react' ? 'AdSlot' : 'data-addmememark')) {
    add('warn', 'no-ads-placed', 'No ad is placed on the site yet.', project.kind === 'react' ? 'Use <AdSlot />.' : 'Add <div data-addmememark="default"></div>.');
  }
  add('manual', 'site-approval', 'AdSense must approve the site first.', 'Pages with little original content are usually rejected.');
  add('manual', 'consent-message', 'A consent message must be published for EEA/UK/Swiss visitors.', 'AdSense > Privacy & messaging.');
  add('manual', 'not-in-apps', 'Do not load this site inside a desktop app or a WebView wrapper.', ADSENSE_POLICY);
}

const SKIP = new Set(['node_modules', 'dist', 'build', 'out', 'ios', 'android', 'coverage', 'vendor']);
const CLICK_BAIT = /광고(를|좀)?\s*(꼭\s*)?(클릭|눌러)|click\s+(on\s+)?(the|our|this|an?)\s+ads?\b|support us by clicking/i;

function scanSource(root, generatedDir) {
  const texts = [];
  const clickBait = [];
  const generated = path.join(root, generatedDir);
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP.has(e.name) && !e.name.startsWith('.') && file !== generated) walk(file);
      } else if (/\.(jsx?|tsx?|mjs|dart|html|vue|svelte|astro)$/.test(e.name) && fs.statSync(file).size < 1_000_000) {
        const text = fs.readFileSync(file, 'utf8');
        texts.push(text);
        text.split('\n').forEach((line, i) => {
          if (CLICK_BAIT.test(line)) clickBait.push(`${path.relative(root, file).replaceAll('\\', '/')}:${i + 1}`);
        });
      }
    }
  };
  walk(root);
  return { clickBait, has: (word) => texts.some((t) => t.includes(word)) };
}
