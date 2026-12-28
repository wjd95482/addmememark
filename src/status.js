import path from 'node:path';
import { doctor } from './doctor.js';
import { readFlutterConfig } from './flutter.js';
import { readWebConfig } from './init.js';
import { isSample } from './ids.js';
import { readJson, readText } from './project.js';

export function readConfig(project) {
  const read = (f) => readText(path.join(project.root, f));
  if (project.kind === 'expo') return readJson(path.join(project.root, project.dir, 'config.json'));
  if (project.kind === 'flutter') return readFlutterConfig(read);
  return readWebConfig(project, read);
}

const TEXT = {
  en: {
    setup: ['Add the ad code', 'Run: npx addmememark init'],
    place: ['Put ads on your screens', 'Tell your AI: "Place the ads and run addmememark doctor."'],
    fix: ['Fix problems', 'Tell your AI: "Run addmememark doctor and fix every error."'],
    idsApp: ['Create your AdMob account and IDs', 'Sign up at https://admob.google.com, add your app, create an ad unit for each ad type, and give the IDs to your AI.'],
    clientWeb: ['Create your AdSense account', 'Sign up at https://adsense.google.com, add your site, and give the ID that starts with ca-pub- to your AI. Google needs it on the site before it reviews anything.'],
    slotWeb: ['Get the site approved and create an ad unit', 'Publish the site, run "npx addmememark doctor --site https://your-site", then request the review in AdSense. It usually takes a few days, sometimes 2-4 weeks. After approval, create a display ad unit and give its number to your AI.'],
    live: ['Switch to real ads', 'Tell your AI: "Turn off testMode in the addmememark config."'],
    payApp: ['Check payment details and consent message', 'In AdMob: Payments, then Privacy & messaging. Google pays out from $100.'],
    payWeb: ['Check payment details and consent message', 'In AdSense: Payments, then Privacy & messaging. Google pays out from $100.'],
    storeApp: ['Publish the app and link it', 'Link the store page in AdMob > App settings and put app-ads.txt on your developer website. New apps get limited ads until this review is done.'],
    storeWeb: ['Check the published site', 'Run: npx addmememark doctor --site https://your-site'],
  },
  ko: {
    setup: ['광고 코드 넣기', '실행: npx addmememark init'],
    place: ['화면에 광고 배치하기', 'AI에게 이렇게 말하세요: "광고를 배치하고 addmememark doctor로 점검해줘."'],
    fix: ['문제 고치기', 'AI에게 이렇게 말하세요: "addmememark doctor를 실행해서 오류를 모두 고쳐줘."'],
    idsApp: ['AdMob 가입하고 ID 만들기', 'https://admob.google.com 에 가입해 앱을 추가하고, 광고 종류마다 광고 단위를 만든 뒤 ID를 AI에게 알려 주세요.'],
    clientWeb: ['AdSense 가입하기', 'https://adsense.google.com 에 가입해 사이트를 추가하고, ca-pub- 로 시작하는 ID를 AI에게 알려 주세요. 이 ID가 사이트에 들어가 있어야 구글이 검토를 시작합니다.'],
    slotWeb: ['사이트 승인받고 광고 단위 만들기', '사이트를 공개하고 "npx addmememark doctor --site https://내사이트"로 점검한 뒤 AdSense에서 검토를 요청하세요. 보통 며칠, 길면 2~4주 걸립니다. 승인되면 디스플레이 광고 단위를 만들고 그 번호를 AI에게 알려 주세요.'],
    live: ['실제 광고로 바꾸기', 'AI에게 이렇게 말하세요: "addmememark 설정에서 testMode를 꺼줘."'],
    payApp: ['지급 정보와 동의 메시지 확인하기', 'AdMob에서 지급, 개인 정보 보호 및 메시지 순서로 확인하세요. 수익은 $100부터 지급됩니다.'],
    payWeb: ['지급 정보와 동의 메시지 확인하기', 'AdSense에서 지급, 개인 정보 보호 및 메시지 순서로 확인하세요. 수익은 $100부터 지급됩니다.'],
    storeApp: ['앱 출시하고 연결하기', 'AdMob의 앱 설정에서 스토어 페이지를 연결하고, 개발자 웹사이트에 app-ads.txt를 올리세요. 이 검토가 끝나기 전에는 광고가 제한적으로만 나옵니다.'],
    storeWeb: ['공개된 사이트 점검하기', '실행: npx addmememark doctor --site https://내사이트'],
  },
};

/**
 * One list from "nothing" to "earning". state: 'done' | 'todo' | 'check'.
 * 'check' means only the user can see it, in the Google console.
 * next: the first thing to do. When only checks are left, all of them.
 */
export function status(project, lang) {
  const text = TEXT[lang] ?? TEXT.en;
  const web = project.kind === 'html' || project.kind === 'react';
  const config = readConfig(project);
  const issues = config ? doctor(project).issues : [];
  const has = (...ids) => issues.some((i) => ids.includes(i.id));
  const own = (v) => Boolean(v) && !isSample(v);
  const hasIds = Boolean(config) && !web && ['android', 'ios'].some((os) => own(config[os]?.appId) && ['banner', 'interstitial', 'rewarded'].some((f) => own(config[os][f])));

  const steps = [];
  const step = (id, state, key = id) => steps.push({ id, state, title: text[key][0], how: text[key][1] });
  const done = (ok) => (ok ? 'done' : 'todo');
  const unplaced = ['no-ads-placed', 'no-provider', 'not-started'];
  step('setup', done(config));
  step('place', done(config && !has(...unplaced)));
  if (issues.some((i) => i.level === 'error' && !unplaced.includes(i.id))) step('fix', 'todo');
  if (web) {
    step('account', done(config?.client), 'clientWeb');
    step('approval', done(config && Object.values(config.slots ?? {}).some(Boolean)), 'slotWeb');
  } else {
    step('ids', done(hasIds), 'idsApp');
    step('live', done(hasIds && !config.testMode));
  }
  step('pay', 'check', web ? 'payWeb' : 'payApp');
  step('publish', 'check', web ? 'storeWeb' : 'storeApp');
  const todo = steps.find((s) => s.state === 'todo');
  const next = (todo ? [todo] : steps.filter((s) => s.state === 'check')).map((s) => s.id);
  return { ok: true, platform: project.kind, done: steps.filter((s) => s.state === 'done').length, total: steps.length, next, steps };
}

export function printStatus(r, lang) {
  const ko = lang === 'ko';
  const mark = { done: '[x]', todo: '[ ]', check: '[?]' };
  return [
    ko ? `광고 수익까지: ${r.total}단계 중 ${r.done}단계 완료` : `On the way to ad revenue: ${r.done} of ${r.total} steps done`,
    '',
    ...r.steps.map((s) => `  ${mark[s.state]} ${s.title}`),
    '',
    ko ? '지금 할 일' : 'Do this now',
    ...r.steps.filter((s) => r.next.includes(s.id)).map((s) => `  ${s.title}\n    ${s.how}`),
    '',
    ko ? '[?] 표시는 구글 화면에서 직접 확인해야 합니다.' : '[?] Only you can check this, in the Google console.',
  ].join('\n');
}
