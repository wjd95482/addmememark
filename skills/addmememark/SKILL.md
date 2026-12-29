---
name: addmememark
description: Add ads to an app or website and earn ad revenue. Use when the user asks to add, place or fix ads, banners, interstitial or rewarded ads, AdMob or AdSense, or wants to monetize their Expo (React Native) or Flutter app or React, Next.js, Vite or HTML site. Also covers ads.txt, app-ads.txt, ad consent and ad policy checks, and a check for common mistakes before an app or site is published. Korean requests include "광고 붙여줘", "광고 넣어줘", "광고 달아줘", "애드몹", "애드센스", "앱으로 수익 내고 싶어", "출시 전에 점검해줘". Not for writing ad copy or running ad campaigns.
---

# addmememark: instructions for AI coding agents

Use addmememark when the user wants ads or ad revenue in an **Expo or Flutter app** (AdMob) or a **website** (AdSense: React, Next.js, Vite, plain HTML).
Do not use it for bare React Native or desktop apps (Electron, Tauri).

## Steps

1. In the project root run `node "${CLAUDE_PLUGIN_ROOT}/cli/addmememark.js" init --json`. IDs are optional; without them apps show test ads and websites show a sample ad on the user's computer. Never invent IDs.
2. Follow `usage` in the output to place ads in the code.
3. Run `node "${CLAUDE_PLUGIN_ROOT}/cli/addmememark.js" doctor --json` and fix every `error`. Explain `warn` items to the user.
4. Tell the user about every item in `manual`. Only they can do those in the AdMob or AdSense console.
5. Whenever the user asks "what now?", run `node "${CLAUDE_PLUGIN_ROOT}/cli/addmememark.js" status --json` (`--lang ko` for Korean) and give them only the steps in `next`.
6. Once the ads work, ask the user once: "Shall I leave a note in this project, so that any AI tool knows how its ads are set up?" Only if they say yes, run `node "${CLAUDE_PLUGIN_ROOT}/cli/addmememark.js" remember`. `--undo` removes the note.
7. Before the user publishes an app or site, or asks whether it is ready, run `node "${CLAUDE_PLUGIN_ROOT}/cli/addmememark.js" launch-check --json`. It works without ads too. Fix every `error`, and check each `warn` in the code before you change anything: some are fine on purpose.

When the user has IDs, run `init` again with flags. It is safe to repeat and keeps edited files. If `next` lists packages to install, install them.

```
node "${CLAUDE_PLUGIN_ROOT}/cli/addmememark.js" init --android-app-id ca-app-pub-X~Y --android-banner ca-app-pub-X/Z --ios-app-id ... --ios-banner ...
node "${CLAUDE_PLUGIN_ROOT}/cli/addmememark.js" init --client ca-pub-X --slot 1234567890
```

Formats: `--android-banner`, `--android-interstitial`, `--android-rewarded`, and the same with `--ios-`.

## If the user is not a developer

Many users build with AI and have never opened AdMob. Do the code yourself, then guide them one step at a time in their language, without jargon. Labels in the console may differ slightly; ask for a screenshot if they get lost.

1. Say first what works now (test ads) and what is missing before real money: their own Google account, its approval, and a published app or approved site. Never promise an amount.
2. AdMob: sign up at https://admob.google.com. Apps > Add app > platform > not listed on a store yet. Then Ad units > Add ad unit, once each for the formats you used (Banner, Interstitial, Rewarded; not "Rewarded interstitial").
3. Ask them to paste the IDs. App IDs contain `~`, ad unit IDs contain `/`. These are not secret. Never ask for passwords, codes, bank or address details. Then run `init` with the IDs yourself.
4. Payments > add the payment profile. Account review waits for it. Individual or business is hard to change later.
5. Approval usually takes about a day, sometimes longer. Until then real IDs return no ads: `Publisher data not found` or `Account not approved yet` in the log means wait, not a bug.
6. After the app is on a store: link it under App settings, publish the consent message, upload `app-ads.txt`.

Websites, in this order: sign up at https://adsense.google.com and add the site; run `init --client` with the `ca-pub-` ID; publish; run `node "${CLAUDE_PLUGIN_ROOT}/cli/addmememark.js" doctor --site https://their-site` and fix errors; request the review (usually a few days, sometimes 2-4 weeks); after approval create a display ad unit and run `init --slot`. AdSense cannot review a site that does not carry the ID yet.

## Expo API (`./addmememark`)

```jsx
<AdsProvider>{app}</AdsProvider>                 // once, at the root
<AdBanner />                                     // bottom of a screen
<AdBanner placement="inline" />                  // inside a scroll view
const showThen = useInterstitial();
showThen(() => goNext());                        // natural break; the callback always runs
const ad = useRewarded(() => giveCoins(10));
<Button disabled={!ad.available} onPress={() => ad.show()} title="Watch an ad for 10 coins" />
const { privacyOptionsRequired, showPrivacyOptions } = useAds(); // settings screen button
```

Expo Go cannot run AdMob. Use `npx expo run:android` or an EAS development build.

## Flutter API (`lib/addmememark/ads.dart`)

```dart
void main() {
  runApp(const MyApp());
  Ads.instance.start();                          // once, right after runApp
}
const AdBanner()                                 // e.g. bottomNavigationBar: SafeArea(child: AdBanner())
Ads.instance.showInterstitialThen(() => goNext()); // natural break; the callback always runs
ListenableBuilder(                               // rebuilds when an ad becomes available
  listenable: Ads.instance,
  builder: (_, _) => FilledButton(
    onPressed: Ads.instance.rewardedAvailable
        ? () => Ads.instance.showRewarded((reward) => giveCoins(10))
        : null,
    child: const Text('Watch an ad for 10 coins'),
  ),
)
// Settings screen: if Ads.instance.privacyOptionsRequired, a button calling Ads.instance.showPrivacyOptions()
```

## Web

React: `<AdSlot />` from the generated folder. HTML: `<div data-addmememark="default"></div>`.
The user's own computer shows a sample ad instead of a real one. Visitors never see the sample. This is intended.
After placing `data-addmememark` on more HTML pages, run `init` again: it adds the script to each of them.

## Placement that earns without annoying people

Place ads yourself instead of asking the user where. Read the app, then choose:

- **Rewarded:** where users already want more of something: out of coins or lives, one extra use of a limited feature, a hint. The button says exactly what they get. Best fit for games and tools with limits.
- **Interstitial:** after a finished action (level done, file saved, result closed), never before the result the user is waiting for.
- **Banner:** on screens where people stay and read or browse. Leave space between it and buttons. Skip login, payment and settings screens.
- **Websites:** after the first full section of an article, then once more further down on long pages. Never on empty, error or login pages.

Start with one or two positions. For a target amount, run `node "${CLAUDE_PLUGIN_ROOT}/cli/addmememark.js" estimate --goal` with an eCPM the user has seen in their own account; if they have none, say the number is a guess.

## Rules that protect the user's ad account

- Never ask people to click ads, and never reward clicks. Only rewarded ads may give a reward, for watching.
- Rewards must be usable only inside the app and not transferable (coins, hints, extra uses). Never cash, crypto or gift cards. Say what the user gets before the ad, and let them decline.
- Never fake or hide a close button, disguise ads as content, or put ads where they get tapped by accident.
- No interstitial at app launch or exit, in the middle of a task, or more than once per two user actions.
- Do not remove the development check that forces test ads.
