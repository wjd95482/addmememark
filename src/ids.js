// Google's public sample IDs. Safe to click, never earn money.
export const SAMPLE_PUBLISHER = '3940256099942544';
export const SAMPLE_APP_ID = {
  android: 'ca-app-pub-3940256099942544~3347511713',
  ios: 'ca-app-pub-3940256099942544~1458002511',
};

const APP_ID = /^ca-app-pub-(\d{16})~\d{6,}$/;
const UNIT_ID = /^ca-app-pub-(\d{16})\/\d{6,}$/;
const CLIENT = /^ca-pub-(\d{16})$/;

export const isAppId = (v) => APP_ID.test(v);
export const isUnitId = (v) => UNIT_ID.test(v);
export const isClient = (v) => CLIENT.test(v);
export const isSlot = (v) => /^\d{6,}$/.test(v);

/** The 16-digit publisher number inside any AdMob/AdSense ID, or null. */
export function publisherOf(id) {
  const m = APP_ID.exec(id) ?? UNIT_ID.exec(id) ?? CLIENT.exec(id);
  return m ? m[1] : null;
}

export const isSample = (id) => publisherOf(id) === SAMPLE_PUBLISHER;

/** Same line format for ads.txt (web) and app-ads.txt (apps). */
export const adsTxtLine = (publisher) => `google.com, pub-${publisher}, DIRECT, f08c47fec0942fa0`;

export function hasAdsTxtEntry(text, publisher) {
  return text.split(/\r?\n/).some((line) => {
    const f = line.split('#')[0].split(',').map((s) => s.trim().toLowerCase());
    return f[0] === 'google.com' && f[1] === `pub-${publisher}` && f[2] === 'direct';
  });
}
