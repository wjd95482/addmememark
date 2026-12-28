import fs from 'node:fs';
import path from 'node:path';

export class UserError extends Error {}

export function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

export function readJson(file) {
  const text = readText(file);
  if (text === null) return null;
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (e) {
    throw new UserError(`${path.basename(file)} is not valid JSON: ${e.message}`);
  }
}

export const toJson = (v) => JSON.stringify(v, null, 2) + '\n';

const exists = (root, ...p) => fs.existsSync(path.join(root, ...p));

/**
 * kind: 'expo' | 'flutter' | 'react' | 'html'
 * dir:  where generated code goes, relative to root
 */
export function detect(root, forced) {
  const pkg = readJson(path.join(root, 'package.json'));
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
  const base = { root, pkg, deps, typescript: exists(root, 'tsconfig.json') };

  // Checked first and not overridable: AdSense bans ads inside software applications.
  if (deps.electron || deps['@tauri-apps/api'] || exists(root, 'src-tauri')) {
    throw new UserError(
      'Desktop apps (Electron/Tauri) are not supported: AdSense policy forbids ads inside software applications, and AdMob is mobile only. See https://support.google.com/adsense/answer/48182',
    );
  }
  const pubspec = readText(path.join(root, 'pubspec.yaml'));
  if (forced === 'flutter' || (!forced && /^\s+sdk:\s*flutter\s*$/m.test(pubspec ?? ''))) {
    if (pubspec === null) throw new UserError('--platform flutter was given, but there is no pubspec.yaml.');
    return { ...base, kind: 'flutter', dir: 'lib/addmememark', pubspec };
  }
  if (!forced) {
    if (deps['react-native'] && !deps.expo) {
      throw new UserError('Bare React Native is not supported yet. Use react-native-google-mobile-ads directly.');
    }
  }

  const expo = { ...base, kind: 'expo', dir: 'addmememark' };
  if (forced === 'expo') {
    if (!deps.expo) throw new UserError('--platform expo was given, but "expo" is not in package.json.');
    return expo;
  }
  if (deps.expo && !forced) return expo;

  if (deps.react && !deps.expo) {
    return { ...base, kind: 'react', next: Boolean(deps.next), dir: exists(root, 'src') ? 'src/addmememark' : 'addmememark', publicDir: 'public' };
  }
  if (exists(root, 'index.html')) {
    // Bundlers copy public/ to the site root. A plain static site is served from the root itself.
    const publicDir = pkg && (exists(root, 'public') || deps.vite) ? 'public' : '';
    return { ...base, kind: 'html', dir: path.posix.join(publicDir, 'addmememark'), publicDir };
  }
  throw new UserError(
    'No supported project found here. Supported: Expo and Flutter apps, React/Next.js/Vite sites, and sites with an index.html in the project root. Run this in the project root or pass --dir.',
  );
}

const SKIP = new Set(['node_modules', 'dist', 'build', 'out', 'ios', 'android', 'coverage', 'vendor']);

/** Source files below root, as relative paths with "/". Skips dependencies, build output and dot folders. */
export function listFiles(root, pattern, skipDir) {
  const found = [];
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const file = path.posix.join(rel, e.name);
      if (e.isDirectory()) {
        if (!SKIP.has(e.name) && !e.name.startsWith('.') && file !== skipDir) walk(file);
      } else if (pattern.test(e.name) && fs.statSync(path.join(root, file)).size < 1_000_000) found.push(file);
    }
  };
  walk('');
  return found;
}

/** Collects file writes so that --dry-run and real runs share one path. */
export class Changes {
  constructor(root) {
    this.root = root;
    this.files = new Map();
    this.list = [];
  }
  read(rel) {
    return this.files.get(rel) ?? readText(path.join(this.root, rel));
  }
  write(rel, content) {
    const before = this.read(rel);
    if (before === content) return;
    this.files.set(rel, content);
    if (!this.list.some((c) => c.path === rel)) {
      this.list.push({ path: rel, action: before === null ? 'create' : 'update' });
    }
  }
  /** Generated code the user may have edited: never overwrite unless forced. */
  template(rel, content, force) {
    const before = this.read(rel);
    const same = before?.replace(/\r\n/g, '\n') === content;
    if (before !== null && !same && !force) this.list.push({ path: rel, action: 'keep' });
    else if (!same) this.write(rel, content);
  }
  commit() {
    for (const [rel, content] of this.files) {
      const file = path.join(this.root, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content);
    }
  }
}

const templates = new URL('../templates/', import.meta.url);
export const template = (name) =>
  fs.readFileSync(new URL(name, templates), 'utf8').replace(/\r\n/g, '\n');
