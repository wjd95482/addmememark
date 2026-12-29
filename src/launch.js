import path from 'node:path';
import { checkSource, doctor, hasOtherSecret, scanSource, shorten } from './doctor.js';
import { readJson, readText } from './project.js';
import { readConfig } from './status.js';

const NOT_SHIPPED = /(^|\/)(tests?|__tests__|e2e|scripts|integration_test)\/|\.(test|spec|config)\.\w+$|_test\.dart$/;
const LOCAL = /\bhttps?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d+\.\d+)\b/;
const UNFINISHED = /lorem ipsum|coming soon|(기능|서비스|페이지)[은는이가]?\s*준비\s?중/i;
const SIGN_UP = /createUserWithEmailAndPassword|\.signUp\(|signInWithOAuth|signInWithPopup|signInWithCredential/;
const DELETE_ACCOUNT = /delete[_-]?(my[_-]?)?(account|user)|delete (my |your )?account|탈퇴|계정\s?삭제/i;
const PRIVACY = /privacy|개인정보/i;
const DEFAULT_TITLE = /<title>\s*(|Vite( \+ .*)?|React App|Document|Create Next App|Untitled.*)\s*<\/title>/i;
const KEY = /=\s*['"]?sk-(?=[\w-]*\d)(?=[\w-]*[A-Z])[\w-]{24,}/;
const PUBLIC_VAR = /^\s*(export\s+)?(EXPO_PUBLIC_|NEXT_PUBLIC_|VITE_|REACT_APP_)/;
const SENSITIVE = ['CAMERA', 'RECORD_AUDIO', 'ACCESS_FINE_LOCATION', 'ACCESS_BACKGROUND_LOCATION', 'READ_CONTACTS', 'READ_SMS', 'READ_MEDIA_IMAGES'];

/** Mistakes that are common in apps built with AI. Works with or without ads. */
export function launchCheck(project) {
  const read = (f) => readText(path.join(project.root, f));
  const hasAds = Boolean(readConfig(project));
  const issues = hasAds ? doctor(project).issues : [];
  const add = (level, id, message, fix) => issues.push({ level, id, message, fix });
  const source = scanSource(project.root, project.dir);
  if (!hasAds) checkSource(source, add);

  const found = (pattern) => shorten(source.find(pattern).filter((h) => !NOT_SHIPPED.test(h.replace(/:\d+$/, ''))));
  const local = found(LOCAL);
  if (local) add('warn', 'local-address', `An address that only works on your computer is used: ${local}`, 'Users cannot reach it. Use the address of your published server, unless this code runs only during development.');
  const unfinished = found(UNFINISHED);
  if (unfinished) add('warn', 'unfinished-text', `Placeholder text is still there: ${unfinished}`, 'Finish the feature or remove it. Stores reject apps that look unfinished.');
  if (!source.find(PRIVACY).length) add('warn', 'no-privacy-policy', 'Nothing in the code mentions a privacy policy.', 'Publish one and link to it. Google Play, the App Store, AdMob and AdSense all ask for it. A site that collects nothing and has no ads may not need it.');
  const web = project.kind === 'html' || project.kind === 'react';
  if (!web && source.find(SIGN_UP).length && !source.find(DELETE_ACCOUNT).length) {
    add('warn', 'no-account-deletion', 'Users can sign up, but no way to delete the account was found.', 'Google Play and the App Store require one inside the app.');
  }

  checkEnv(project, read, add);
  for (const file of ['firestore.rules', 'storage.rules', 'database.rules.json']) {
    if (isOpen(read(file) ?? '')) add('error', 'open-database', `${file} lets anyone write to your database.`, 'Change the rules so that signed-in users can only change their own data.');
  }
  if (project.kind === 'expo') checkExpoApp(read, project, add);
  else if (project.kind === 'flutter') checkFlutterApp(read, add);
  else checkPage(read, source, add);

  if (!web) {
    add('manual', 'release-build', 'Install the release build on a real phone and open it.', 'Some crashes never happen in development.');
    add('manual', 'data-safety', 'Fill in the data forms of the store to match what the app really collects.', 'Ads count: they use the advertising ID.');
  }
  return { ok: !issues.some((i) => i.level === 'error'), platform: project.kind, issues };
}

/** Rules that let anyone write, also the time-limited ones Firebase calls test mode. Reading is often public on purpose. */
function isOpen(text) {
  const code = text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  return /allow\s+[\w\s,]*\b(write|create|update|delete)\b[\w\s,]*(:\s*if\s+(true|request\.time\s*<\s*timestamp\.date\([^)]*\))\s*)?;/.test(code) || /"\.write"\s*:\s*("?true"?|"now\s*<\s*\d+")/.test(code);
}

function checkEnv(project, read, add) {
  const bundled = project.kind === 'flutter' ? (f) => new RegExp(`^\\s*-\\s*${f.replaceAll('.', '\\.')}\\s*$`, 'm').test(project.pubspec) : () => false;
  const files = ['.env', '.env.local', '.env.production'].filter((f) => read(f) !== null);
  for (const file of files) {
    read(file).split('\n').forEach((line, i) => {
      if ((KEY.test(line) || hasOtherSecret(line)) && (PUBLIC_VAR.test(line) || bundled(file))) {
        add('error', 'exposed-key', `${file}:${i + 1} puts what looks like a secret key into the app or site, where anyone can read it.`, 'Delete the key in the provider console and create a new one. Keep it on a server that your app calls.');
      }
    });
  }
  if (files.includes('.env') && read('.git/HEAD') !== null && !/^\/?(\*\*\/)?\.env\*?\s*$/m.test(read('.gitignore') ?? '')) {
    add('warn', 'env-not-ignored', '.env is not listed in .gitignore, so its keys can end up on GitHub.', 'Add a line with .env to .gitignore. If it was already pushed, replace the keys.');
  }
}

function checkExpoApp(read, project, add) {
  if (read('app.config.js') !== null || read('app.config.ts') !== null) {
    add('manual', 'app-details', 'Your Expo config is code, so the app name, icon, version and package name were not checked.', 'Run "npx expo config" and look at them.');
    return;
  }
  const app = readJson(path.join(project.root, 'app.json'))?.expo ?? {};
  const names = [app.android?.package, app.ios?.bundleIdentifier];
  if (!names.some(Boolean)) add('warn', 'no-app-name-id', 'app.json has no android.package or ios.bundleIdentifier.', 'Choose one such as com.yourname.appname. It can never change after release.');
  else if (names.some((n) => /^com\.(example|anonymous)\b/.test(n ?? ''))) add('error', 'sample-app-name-id', 'The app still has a sample package name.', 'Change android.package and ios.bundleIdentifier in app.json. They can never change after release.');
  if (!app.icon && !app.android?.icon && !app.android?.adaptiveIcon) add('warn', 'no-icon', 'app.json has no app icon.', 'Set "icon" to a 1024x1024 PNG.');
  if (!app.version) add('warn', 'no-version', 'app.json has no version.', 'Set "version", for example "1.0.0".');
  const asked = (app.android?.permissions ?? []).map((p) => String(p).split('.').pop()).filter((p) => SENSITIVE.includes(p));
  if (asked.length) add('manual', 'permissions', `The app asks for: ${asked.join(', ')}.`, 'Remove each one the app does not use. Google Play asks you to explain them.');
}

function checkFlutterApp(read, add) {
  const gradle = read('android/app/build.gradle.kts') ?? read('android/app/build.gradle');
  if (gradle === null) return;
  if (/applicationId\s*=?\s*["']com\.example\b/.test(gradle)) add('error', 'sample-app-name-id', 'The app still has the sample package name com.example.', 'Change applicationId in android/app/build.gradle. Google Play refuses com.example, and the name can never change after release.');
  if (/^\s*signingConfig\s*=?\s*signingConfigs\.(debug\b|getByName\("debug"\))/m.test(gradle)) {
    add('error', 'debug-signing', 'The release build is signed with the debug key.', 'Google Play refuses it. Create an upload key: https://docs.flutter.dev/deployment/android#sign-the-app');
  }
}

function checkPage(read, source, add) {
  const html = read('index.html') ?? read('public/index.html');
  if (html === null) {
    if (source.find(/title:\s*['"]Create Next App['"]/).length) add('warn', 'default-title', 'The site still has the title "Create Next App".', 'Set title and description in the metadata of app/layout.');
    return;
  }
  if (!/<title>/i.test(html) || DEFAULT_TITLE.test(html)) add('warn', 'default-title', 'The page has no title of its own.', 'Set <title> to what the site does. It is the headline in search results.');
  if (!/<meta[^>]+name=["']description["']/i.test(html)) add('warn', 'no-description', 'The page has no description.', 'Add <meta name="description" content="...">. Search results show it under the title.');
  if (!/<meta[^>]+name=["']viewport["']/i.test(html)) add('warn', 'no-viewport', 'The page is not set up for phones, so text looks tiny there.', 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.');
}
