import path from 'node:path';
import { appAdsTxt, appIdOrSample, checkMobileConfig, mergeMobileConfig, withProguard } from './mobile.js';
import { UserError, template } from './project.js';

const LIB = 'google_mobile_ads';
const CONFIG = 'lib/addmememark/config.dart';
const MANIFEST = 'android/app/src/main/AndroidManifest.xml';
// Flutter's Gradle plugin picks this file up by itself in release builds.
const RULES = 'android/app/proguard-rules.pro';
const PLIST = 'ios/Runner/Info.plist';
const APP_ID = 'com.google.android.gms.ads.APPLICATION_ID';
const DELAY = 'com.google.android.gms.ads.DELAY_APP_MEASUREMENT_INIT';
const JSON_BLOCK = /(r''')([\s\S]*?)(''')/;

function readConfig(text) {
  const m = JSON_BLOCK.exec(text ?? '');
  if (!m) return null;
  try {
    return JSON.parse(m[2]);
  } catch (e) {
    throw new UserError(`${CONFIG} does not contain valid JSON: ${e.message}`);
  }
}

export const readFlutterConfig = (read) => readConfig(read(CONFIG));

const metaTag = (name) => new RegExp(`<meta-data\\b[^>]*android:name="${name.replaceAll('.', '\\.')}"[^>]*/>`);
const attr = (tag, name) => new RegExp(`${name}="([^"]*)"`).exec(tag ?? '')?.[1];
const plistString = (key) => new RegExp(`(<key>${key}</key>\\s*<string>)([^<]*)(</string>)`);

function setMeta(xml, name, value) {
  const tag = `<meta-data android:name="${name}" android:value="${value}"/>`;
  if (metaTag(name).test(xml)) return xml.replace(metaTag(name), tag);
  return xml.replace(/[ \t]*<\/application>/, (end) => `        ${tag}\n${end}`);
}

export function initFlutter(project, opts, changes) {
  const old = changes.read(CONFIG);
  if (old !== null && !JSON_BLOCK.test(old) && !opts.force) throw new UserError(`${CONFIG} has no r'''...''' block. Use --force to regenerate it.`);
  const config = mergeMobileConfig(readConfig(old) ?? {}, opts);
  const base = old !== null && JSON_BLOCK.test(old) ? old.replace(/\r\n/g, '\n') : template('flutter/config.dart');
  changes.write(CONFIG, base.replace(JSON_BLOCK, (_, a, _b, c) => `${a}\n${JSON.stringify(config, null, 2)}\n${c}`));
  for (const name of ['ads.dart', 'gate.dart']) changes.template(`lib/addmememark/${name}`, template(`flutter/${name}`), opts.force);

  const manual = [];
  const manifest = changes.read(MANIFEST);
  if (manifest?.includes('</application>')) {
    changes.write(MANIFEST, setMeta(setMeta(manifest, APP_ID, appIdOrSample(config, 'android')), DELAY, 'true'));
    const rules = changes.read(RULES) ?? '';
    if (withProguard(rules) !== rules) changes.write(RULES, withProguard(rules) + '\n');
  }
  const plist = changes.read(PLIST);
  if (plist?.includes('</dict>')) {
    const id = appIdOrSample(config, 'ios');
    let next = plist;
    if (plistString('GADApplicationIdentifier').test(next)) {
      next = next.replace(plistString('GADApplicationIdentifier'), (_, a, _b, c) => a + id + c);
    } else {
      const at = next.lastIndexOf('</dict>');
      next = `${next.slice(0, at)}\t<key>GADApplicationIdentifier</key>\n\t<string>${id}</string>\n\t<key>GADDelayAppMeasurementInit</key>\n\t<true/>\n${next.slice(at)}`;
    }
    changes.write(PLIST, next);
    manual.push('iOS: add SKAdNetworkItems from https://developers.google.com/admob/ios/privacy/strategies and NSUserTrackingUsageDescription to ios/Runner/Info.plist.');
  }
  if (manifest === null && plist === null) throw new UserError('No android or ios folder found. AdMob supports Android and iOS only. Add them with: flutter create --platforms=android,ios .');

  manual.unshift(...appAdsTxt(config, 'app-ads.txt', changes));
  manual.push('In AdMob, open "Privacy & messaging" and publish a consent message. EEA/UK users see no ads without it. Add the iOS tracking (IDFA) message there too.');

  return {
    usage: [
      "import 'addmememark/ads.dart'; (files are in lib/addmememark)",
      '1. In main(), right after runApp(...): Ads.instance.start();',
      '2. Banner: const AdBanner() at the bottom of a screen, for example Scaffold(bottomNavigationBar: SafeArea(child: AdBanner())).',
      '3. Interstitial at a natural break: Ads.instance.showInterstitialThen(() => goNext());',
      '4. Rewarded: ListenableBuilder(listenable: Ads.instance, builder: (_, _) => FilledButton(onPressed: Ads.instance.rewardedAvailable ? () => Ads.instance.showRewarded((reward) => grantItem()) : null, child: Text("Watch an ad for 10 coins")))',
      '5. In settings: when Ads.instance.privacyOptionsRequired is true, show a button calling Ads.instance.showPrivacyOptions().',
    ],
    next: [
      ...(hasLib(project) ? [] : [`Install the package: flutter pub add ${LIB}`]),
      'flutter run (debug builds always show test ads)',
      'npx addmememark doctor',
    ],
    manual,
  };
}

const hasLib = (project) => new RegExp(`^\\s+${LIB}:`, 'm').test(project.pubspec);

export function checkFlutter(project, add, read, source) {
  const config = readConfig(read(CONFIG));
  if (!config) throw new UserError('addmememark is not set up here. Run: npx addmememark init');

  if (!hasLib(project)) add('error', 'missing-package', `${LIB} is not in pubspec.yaml.`, `flutter pub add ${LIB}`);
  checkMobileConfig(config, CONFIG, 'app-ads.txt', add);

  const manifest = read(MANIFEST);
  if (manifest !== null) {
    const id = attr(metaTag(APP_ID).exec(manifest)?.[0], 'android:value');
    if (!id) add('error', 'missing-app-id', `${path.basename(MANIFEST)} has no AdMob app ID. The app crashes at launch.`, 'npx addmememark init');
    else if (id !== appIdOrSample(config, 'android')) add('error', 'app-id-mismatch', `The Android app ID differs between AndroidManifest.xml and ${CONFIG}.`, 'npx addmememark init');
  }
  const rules = read(RULES) ?? '';
  if (manifest !== null && withProguard(rules) !== rules) {
    add('error', 'missing-proguard', `Release builds crash at launch: keep rules are missing in ${RULES}.`, 'npx addmememark init');
  }
  const plist = read(PLIST);
  if (plist !== null) {
    const id = plistString('GADApplicationIdentifier').exec(plist)?.[2];
    if (!id) add('error', 'missing-app-id', 'Info.plist has no GADApplicationIdentifier. The app crashes at launch.', 'npx addmememark init');
    else if (id !== appIdOrSample(config, 'ios')) add('error', 'app-id-mismatch', `The iOS app ID differs between Info.plist and ${CONFIG}.`, 'npx addmememark init');
    if (!plist.includes('NSUserTrackingUsageDescription')) add('warn', 'ios-tracking-text', 'iOS shows no tracking prompt without NSUserTrackingUsageDescription.', 'Add it to ios/Runner/Info.plist, in the language of your users.');
  }

  if (!source.has('Ads.instance.start(')) add('error', 'not-started', 'Ads.instance.start() is never called, so no ad can load.', 'Call it in main(), right after runApp(...).');
  else if (!['AdBanner(', 'showInterstitialThen(', 'showRewarded('].some((w) => source.has(w))) add('warn', 'no-ads-placed', 'No ad is placed in the app yet.', 'Use AdBanner(), showInterstitialThen() or showRewarded().');
  if (!source.has('showPrivacyOptions(')) add('warn', 'no-privacy-button', 'Users who must be able to change consent have no way to do it.', 'In settings, show a button calling Ads.instance.showPrivacyOptions() when privacyOptionsRequired is true.');
}
