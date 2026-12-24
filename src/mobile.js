// AdMob settings shared by Expo and Flutter.
import { SAMPLE_APP_ID, adsTxtLine, isAppId, isSample, isUnitId, publisherOf } from './ids.js';
import { UserError } from './project.js';

export const FORMATS = ['banner', 'interstitial', 'rewarded'];

// Without these, code shrinking breaks release builds only: the consent form fails, and the app
// crashes at launch because the ads SDK's WorkManager database loses its constructor.
export const PROGUARD = [
  '-keep class com.google.android.gms.internal.consent_sdk.** { *; }',
  '-keep class * extends androidx.room.RoomDatabase { void <init>(); }',
];

export function withProguard(rules) {
  const missing = PROGUARD.filter((rule) => !rules.includes(rule));
  return missing.length ? [rules.trimEnd(), ...missing].filter(Boolean).join('\n') : rules;
}

export function take(opts, key, valid, example) {
  const v = opts[key];
  if (v === undefined) return undefined;
  if (!valid(v)) throw new UserError(`--${key} "${v}" is not valid. Expected something like ${example}`);
  return v;
}

/** Existing settings win over defaults, command line flags win over both. */
export function mergeMobileConfig(old, opts) {
  const config = {
    testMode: old.testMode ?? true,
    ageTreatment: old.ageTreatment ?? 'unspecified',
    maxAdContentRating: old.maxAdContentRating ?? 'PG',
    interstitial: { everyActions: 3, minIntervalSeconds: 60, ...old.interstitial },
  };
  let gotUnit = false;
  for (const os of ['android', 'ios']) {
    config[os] = { appId: '', banner: '', interstitial: '', rewarded: '', ...old[os] };
    config[os].appId = take(opts, `${os}-app-id`, isAppId, SAMPLE_APP_ID[os]) ?? config[os].appId;
    for (const format of FORMATS) {
      const id = take(opts, `${os}-${format}`, isUnitId, 'ca-app-pub-1234567890123456/1234567890');
      if (id) {
        config[os][format] = id;
        gotUnit = true;
      }
    }
  }
  if (gotUnit) config.testMode = false;
  return config;
}

/** The native SDK crashes at launch without an app ID, so fall back to Google's sample. */
export const appIdOrSample = (config, os) => config[os].appId || SAMPLE_APP_ID[os];

/** Writes app-ads.txt once real IDs exist and returns what only the user can do. */
export function appAdsTxt(config, file, changes) {
  const publisher = [config.android.appId, config.ios.appId].filter((id) => id && !isSample(id)).map(publisherOf)[0];
  if (!publisher) {
    return ['Create the app and ad units at https://admob.google.com, then run "npx addmememark init" again with the IDs. Until then only test ads show.'];
  }
  changes.write(file, adsTxtLine(publisher) + '\n');
  return [`Upload ${file} to the root of the developer website listed in the app stores.`];
}

export function checkMobileConfig(config, configFile, adsTxtFile, add) {
  const publishers = new Set();
  let anyUnit = false;
  for (const os of ['android', 'ios']) {
    const c = config[os] ?? {};
    if (!c.appId) add('warn', 'sample-app-id', `No ${os} app ID. The build uses Google's sample ID and earns nothing.`, `npx addmememark init --${os}-app-id ca-app-pub-...~...`);
    else if (!isAppId(c.appId)) add('error', 'bad-app-id', `${os} app ID "${c.appId}" is not valid. App IDs contain "~".`, 'Copy it from AdMob > App settings.');
    else {
      if (isSample(c.appId)) add('warn', 'sample-app-id', `The ${os} app ID is Google's sample ID.`, 'Use your own app ID before release.');
      publishers.add(publisherOf(c.appId));
    }
    for (const format of FORMATS) {
      const id = c[format];
      if (!id) continue;
      anyUnit = true;
      if (!isUnitId(id)) add('error', 'bad-unit-id', `${os} ${format} ID "${id}" is not valid. Ad unit IDs contain "/".`, 'Copy it from AdMob > Ad units.');
      else {
        if (isSample(id)) add('warn', 'sample-unit-id', `The ${os} ${format} ID is Google's test ID and earns nothing.`, 'Use your own ad unit ID before release.');
        publishers.add(publisherOf(id));
      }
    }
    const used = FORMATS.map((f) => c[f]).filter(Boolean);
    if (new Set(used).size !== used.length) add('error', 'duplicate-unit-id', `The same ${os} ad unit ID is used for more than one format.`, 'Create one ad unit per format.');
  }
  if (publishers.size > 1) add('error', 'publisher-mismatch', `IDs belong to different AdMob accounts: ${[...publishers].map((p) => `pub-${p}`).join(', ')}.`, 'Use IDs from one account.');
  if (config.testMode) add('warn', 'test-mode', 'testMode is on: release builds show test ads and earn nothing.', `Set "testMode": false in ${configFile} before release.`);
  else if (!anyUnit) add('error', 'no-units', 'testMode is off but there are no ad unit IDs, so release builds show no ads.', 'Add ad unit IDs with npx addmememark init.');

  if ((config.interstitial?.everyActions ?? 3) < 2) add('error', 'interstitial-frequency', 'Interstitials may show at most once per two user actions.', 'Set everyActions to 2 or more: https://support.google.com/admob/answer/6201362');
  if ((config.interstitial?.minIntervalSeconds ?? 60) < 30) add('warn', 'interstitial-interval', 'Less than 30 seconds between interstitials drives users away.', 'Use 60 or more.');

  add('manual', 'app-ads-txt', 'app-ads.txt must be on your developer website.', `Upload ${adsTxtFile} to the site root.`);
  add('manual', 'consent-message', 'A consent message must be published in AdMob.', 'AdMob > Privacy & messaging.');
  add('manual', 'children', 'Apps aimed at children need child treatment.', `Set "ageTreatment": "child" and "maxAdContentRating": "G" in ${configFile} if this applies.`);
}
