import { hasAdsTxtEntry, isSample, publisherOf } from './ids.js';
import { UserError } from './project.js';

async function get(url, fetcher) {
  try {
    const r = await fetcher(url, { signal: AbortSignal.timeout(10_000), redirect: 'follow' });
    return { status: r.status, text: r.ok ? await r.text() : '' };
  } catch (e) {
    return { status: 0, text: '', error: e.cause?.code ?? e.name };
  }
}

/** Looks at the published site. Runs only when the user passes --site. */
export async function checkSite(kind, config, site, add, fetcher = fetch) {
  let origin;
  try {
    const url = new URL(/^https?:\/\//i.test(site) ? site : `https://${site}`);
    if (!url.hostname.includes('.')) throw new Error();
    origin = url.origin;
  } catch {
    throw new UserError(`--site "${site}" is not a web address. Expected something like https://example.com`);
  }
  const web = kind === 'html' || kind === 'react';
  const id = web ? config.client : [config.android?.appId, config.ios?.appId].find((v) => v && !isSample(v));
  const publisher = publisherOf(id ?? '');
  if (!publisher) {
    add('warn', 'site-no-id', 'The published site was not checked: there is no publisher ID yet.', 'Run npx addmememark init with your IDs first.');
    return;
  }

  const file = web ? 'ads.txt' : 'app-ads.txt';
  const txt = await get(`${origin}/${file}`, fetcher);
  if (txt.error) {
    add('error', 'site-unreachable', `${origin} could not be opened (${txt.error}).`, 'Check the address, or try again later.');
    return;
  }
  if (!hasAdsTxtEntry(txt.text, publisher)) {
    add('error', 'live-ads-txt', `${origin}/${file} ${txt.status === 200 ? 'does not list your publisher ID' : `answers with status ${txt.status}`}.`, `Publish the generated ${file} at the site root. Google may take a day or more to notice.`);
  }
  if (web) {
    const page = await get(origin, fetcher);
    if (page.status !== 200) add('error', 'live-page', `${origin} answers with status ${page.status}.`, 'AdSense cannot review a site it cannot open.');
    else if (!page.text.includes(config.client)) add('warn', 'live-code', `The home page HTML at ${origin} does not contain ${config.client}.`, 'Publish the latest version, with the google-adsense-account meta tag in <head>.');
  }
}
