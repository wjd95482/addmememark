import path from 'node:path';
import { initFlutter } from './flutter.js';
import { adsTxtLine, hasAdsTxtEntry, isClient, isSlot, publisherOf } from './ids.js';
import { PROGUARD, appAdsTxt, appIdOrSample, mergeMobileConfig, take, withProguard } from './mobile.js';
import { Changes, UserError, listFiles, readJson, template, toJson } from './project.js';

const LIB = 'react-native-google-mobile-ads';
const EXPO_PACKAGES = [LIB, 'expo-build-properties', 'expo-dev-client'];

/** Lowest major.minor in a range such as "^0.86.1", "~0.86" or ">=0.86"; null when unknown. */
export function minVersion(range) {
  const m = /(\d+)\.(\d+)/.exec(range ?? '');
  return m ? [Number(m[1]), Number(m[2])] : null;
}
export const isOldReactNative = (range) => {
  const v = minVersion(range);
  return v !== null && v[0] === 0 && v[1] < 86;
};

export function init(project, opts) {
  const changes = new Changes(project.root);
  const run = { expo: initExpo, flutter: initFlutter }[project.kind] ?? initWeb;
  const result = run(project, opts, changes);
  if (!opts['dry-run']) changes.commit();
  return { ok: true, platform: project.kind, dryRun: Boolean(opts['dry-run']), changes: changes.list, ...result };
}

function initExpo(project, opts, changes) {
  if (isOldReactNative(project.deps['react-native'])) {
    throw new UserError(
      `React Native 0.86 or newer is required by ${LIB} 17 (found ${project.deps['react-native']}). Upgrade the Expo SDK first: npx expo install expo@latest --fix`,
    );
  }
  const file = `${project.dir}/config.json`;
  const old = readJson(path.join(project.root, file)) ?? {};
  const config = mergeMobileConfig(old, opts);
  changes.write(file, toJson(config));
  for (const name of ['index.jsx', 'index.web.jsx', 'gate.js', ...(project.typescript ? ['index.d.ts'] : [])]) {
    changes.template(`${project.dir}/${name}`, template(`expo/${name}`), opts.force);
  }

  const missing = EXPO_PACKAGES.filter((p) => !project.deps[p]);
  const manual = [];
  const plugin = [LIB, {
    androidAppId: appIdOrSample(config, 'android'),
    iosAppId: appIdOrSample(config, 'ios'),
    delayAppMeasurementInit: true,
  }];
  const appJson = readJson(path.join(project.root, 'app.json'));
  const dynamic = ['app.config.js', 'app.config.ts'].find((f) => changes.read(f) !== null);
  if (dynamic || !appJson?.expo) {
    manual.push(
      `Add these to "plugins" in ${dynamic ?? 'your Expo config'}: ${JSON.stringify([
        plugin,
        ['expo-build-properties', { android: { extraProguardRules: PROGUARD.join('\n') } }],
      ])}`,
    );
  } else {
    const plugins = (appJson.expo.plugins ??= []);
    upsertPlugin(plugins, LIB, (o) => ({ ...o, ...plugin[1] }));
    upsertPlugin(plugins, 'expo-build-properties', (o) => {
      const rules = o.android?.extraProguardRules ?? '';
      return { ...o, android: { ...o.android, extraProguardRules: withProguard(rules) } };
    });
    changes.write('app.json', toJson(appJson));
  }

  manual.push(...appAdsTxt(config, `${project.dir}/app-ads.txt`, changes));
  manual.push('iOS: add skAdNetworkItems to the react-native-google-mobile-ads options, from https://developers.google.com/admob/ios/privacy/strategies. Without them advertisers cannot measure installs, which lowers iOS revenue.');
  manual.push('In AdMob, open "Privacy & messaging" and publish a consent message. EEA/UK users see no ads without it. Add the iOS tracking (IDFA) message there too, plus userTrackingUsageDescription in the plugin options.');

  return {
    usage: [
      "import { AdsProvider, AdBanner, useInterstitial, useRewarded, useAds } from './addmememark';",
      '1. Wrap the root component (App.js or app/_layout) once: <AdsProvider>...</AdsProvider>',
      '2. Banner: <AdBanner /> at the bottom of a screen, or <AdBanner placement="inline" /> in scrolling content.',
      '3. Interstitial: const showThen = useInterstitial(); showThen(() => goNext()) at a natural break.',
      '4. Rewarded: const ad = useRewarded(() => grantItem()); <Button disabled={!ad.available} onPress={() => ad.show()} />',
      '5. In settings: const { privacyOptionsRequired, showPrivacyOptions } = useAds(); show a button when required.',
    ],
    next: [
      ...(missing.length ? [`Install packages: npx expo install ${missing.join(' ')}`] : []),
      'Expo Go cannot run AdMob. Make a development build: npx expo run:android (or run:ios)',
      'npx addmememark doctor',
    ],
    manual,
  };
}

function upsertPlugin(plugins, name, update) {
  const i = plugins.findIndex((p) => (Array.isArray(p) ? p[0] : p) === name);
  const current = i >= 0 && Array.isArray(plugins[i]) ? plugins[i][1] ?? {} : {};
  const entry = [name, update(current)];
  if (i >= 0) plugins[i] = entry;
  else plugins.push(entry);
}

const HTML_CONFIG = /^ {2}var CONFIG = (.*);$/m;

export function readWebConfig(project, read) {
  if (project.kind === 'react') {
    const text = read(`${project.dir}/config.json`);
    return text === null ? null : JSON.parse(text);
  }
  const m = HTML_CONFIG.exec(read(`${project.dir}/ads.js`)?.replace(/\r\n/g, '\n') ?? '');
  return m ? JSON.parse(m[1]) : null;
}

function initWeb(project, opts, changes) {
  const old = readWebConfig(project, (f) => changes.read(f)) ?? {};
  const config = { client: old.client ?? '', slots: { default: '', ...old.slots } };
  config.client = take(opts, 'client', isClient, 'ca-pub-1234567890123456') ?? config.client;
  config.slots.default = take(opts, 'slot', isSlot, '1234567890') ?? config.slots.default;

  const usage = [];
  if (project.kind === 'react') {
    changes.write(`${project.dir}/config.json`, toJson(config));
    changes.template(`${project.dir}/index.jsx`, template('react/index.jsx'), opts.force);
    if (project.typescript) changes.template(`${project.dir}/index.d.ts`, template('react/index.d.ts'), opts.force);
    usage.push(`import { AdSlot } from the generated "${project.dir}" folder (adjust the relative path).`, '<AdSlot /> between content sections, not next to buttons or menus.');
  } else {
    const file = `${project.dir}/ads.js`;
    const line = `  var CONFIG = ${JSON.stringify(config)};`;
    const existing = opts.force ? null : changes.read(file)?.replace(/\r\n/g, '\n');
    if (existing && !HTML_CONFIG.test(existing)) throw new UserError(`${file} has no "var CONFIG = ..." line. Use --force to regenerate it.`);
    // Function replacement: "$" in the value must not be treated as a pattern.
    changes.write(file, (existing ?? template('html/ads.js')).replace(HTML_CONFIG, () => line));
    usage.push('<div data-addmememark="default"></div> between content sections, not next to buttons or menus.');
  }

  const manual = [];
  editHtml(project, config, changes, manual);
  if (config.client) {
    const publisher = publisherOf(config.client);
    const file = path.posix.join(project.publicDir, 'ads.txt');
    const text = changes.read(file) ?? '';
    if (!hasAdsTxtEntry(text, publisher)) {
      changes.write(file, (text && !text.endsWith('\n') ? text + '\n' : text) + adsTxtLine(publisher) + '\n');
    }
    if (!config.slots.default) manual.push('Create a display ad unit in AdSense and run "npx addmememark init --slot <data-ad-slot number>".');
  } else {
    manual.push('Sign up at https://adsense.google.com, then run "npx addmememark init --client ca-pub-..." and publish the site: AdSense needs the ID on the site before it reviews it. Add --slot after approval. Until then only sample ads on your computer show.');
  }
  manual.push('The site must be approved by AdSense before live ads appear.');
  manual.push('In AdSense, open "Privacy & messaging" and publish a consent message for EEA/UK/Swiss visitors.');

  return { usage, next: [
    ...(project.kind === 'html' ? ['After placing ads on more pages, run "npx addmememark init" again: it adds the script to each page that has an ad position.'] : []),
    'Open the site on your computer: each ad position shows a sample ad.',
    'npx addmememark doctor',
  ], manual };
}

function editHtml(project, config, changes, manual) {
  const meta = config.client && `<meta name="google-adsense-account" content="${config.client}">`;
  const file = ['index.html', 'public/index.html'].find((f) => changes.read(f) !== null);
  if (!file) {
    if (meta) {
      manual.push(
        project.next
          ? `Add to the metadata export in app/layout: other: { 'google-adsense-account': '${config.client}' }`
          : `Add to <head> on every page: ${meta}`,
      );
    }
    return;
  }
  let html = changes.read(file);
  if (meta) {
    const current = /<meta name="google-adsense-account"[^>]*>/;
    if (current.test(html)) html = html.replace(current, meta);
    else if (html.includes('</head>')) html = html.replace('</head>', `  ${meta}\n</head>`);
    else manual.push(`${file} has no </head>. Add this tag yourself: ${meta}`);
  }
  changes.write(file, html);
  if (project.kind !== 'html') return;

  const pages = new Set([file, ...pagesMissingScript(project, (f) => changes.read(f))]);
  for (const page of pages) {
    const text = changes.read(page);
    if (text.includes('addmememark/ads.js')) continue;
    const tag = scriptTag(project, page);
    if (text.includes('</body>')) changes.write(page, text.replace('</body>', () => `  ${tag}\n</body>`));
    else manual.push(`${page} has no </body>. Add this tag yourself: ${tag}`);
  }
}

/** Relative for plain static sites, which may live in a subfolder. */
function scriptTag(project, page) {
  const src = project.publicDir ? '/addmememark/ads.js' : path.posix.relative(path.posix.dirname(page), 'addmememark/ads.js');
  return `<script src="${src}" defer></script>`;
}

/** HTML pages with an ad position that never loads ads.js. */
export const pagesMissingScript = (project, read) =>
  listFiles(project.root, /\.html$/, project.dir).filter((f) => {
    const text = read(f);
    return /<div\b[^>]*\bdata-addmememark\b/.test(text) && /<body\b|<\/body>/i.test(text) && !text.includes('addmememark/ads.js');
  });
