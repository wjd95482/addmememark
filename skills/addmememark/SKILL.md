---
name: addmememark
description: Add ads to an app or website and earn ad revenue. Use when the user asks to add, place or fix ads, banners, interstitial or rewarded ads, AdMob or AdSense, or wants to monetize their Expo (React Native) or Flutter app or React, Next.js, Vite or HTML site. Also covers ads.txt, app-ads.txt, ad consent and ad policy checks. Korean requests include "광고 붙여줘", "광고 넣어줘", "광고 달아줘", "애드몹", "애드센스", "앱으로 수익 내고 싶어". Not for writing ad copy or running ad campaigns.
---

# addmememark: instructions for AI coding agents

Use addmememark when the user wants ads or ad revenue in an **Expo or Flutter app** (AdMob) or a **website** (AdSense: React, Next.js, Vite, plain HTML).
Do not use it for bare React Native or desktop apps (Electron, Tauri).

## Steps

1. In the project root run `node "${CLAUDE_PLUGIN_ROOT}/cli/addmememark.js" init --json`. IDs are optional; without them apps show test ads and websites show placeholders. Never invent IDs.
2. Follow `usage` in the output to place ads in the code.
3. Run `node "${CLAUDE_PLUGIN_ROOT}/cli/addmememark.js" doctor --json` and fix every `error`. Explain `warn` items to the user.
4. Tell the user about every item in `manual`. Only they can do those in the AdMob or AdSense console.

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

Websites: sign up at https://adsense.google.com, add the site, wait for approval, create a display ad unit, then paste the `ca-pub-` ID and slot number.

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
Localhost shows a dashed placeholder instead of an ad. This is intended.

## Rules that protect the user's ad account

- Never ask people to click ads, and never reward clicks. Only rewarded ads may give a reward, for watching.
- Never fake or hide a close button, disguise ads as content, or put ads where they get tapped by accident.
- No interstitial at app launch or exit, in the middle of a task, or more than once per two user actions.
- Do not remove the development check that forces test ads.
