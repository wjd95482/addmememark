# addmememark

Add ads to an Expo or Flutter app, or a website, with one command. [한국어](README.ko.md)

```
npx addmememark init
```

- **Apps (Expo, Flutter):** AdMob banner, interstitial and rewarded ads
- **Websites (React, Next.js, Vite, HTML):** AdSense display ads

Apps show test ads right away, and websites show a sample ad on your own computer. Add your own IDs when you have them:

```
npx addmememark init --android-app-id ca-app-pub-X~Y --android-banner ca-app-pub-X/Z
npx addmememark init --client ca-pub-X --slot 1234567890
```

## Use it from an AI coding agent

**Claude Code:** install the plugin once, then just say "add ads to my app".

```
/plugin marketplace add wjd95482/addmememark
/plugin install addmememark@addmememark
```

**Cursor, Codex, Gemini CLI and others:** say "use npx addmememark to add ads to my app". The agent instructions are in [AGENTS.md](AGENTS.md).

## What it takes care of

- Consent before ads load (Google UMP), with a privacy options button for settings
- Test ads in development, so you never click your own live ads
- Interstitial limits that follow AdMob policy, and an app that never gets stuck when an ad fails
- Keep rules for release builds: without them, code shrinking makes the app crash at launch
- `ads.txt` and `app-ads.txt`
- `npx addmememark status`: what is done, and the one thing to do next
- `npx addmememark doctor --site https://your-site`: also checks `ads.txt` on your published site
- `npx addmememark estimate --goal 100 --impressions 5 --ecpm-low 1 --ecpm-high 3`: daily users a monthly goal takes
- `npx addmememark launch-check`: finds common mistakes before you publish, with or without ads: exposed secret keys, databases anyone can write to, addresses that only work on your computer, sample package names, debug signing, missing privacy policy
- `npx addmememark remember`: leaves a note in `AGENTS.md` and `CLAUDE.md`, so "add ads" is enough next time in any AI tool. Only when you run it; `--undo` removes it
- `npx addmememark doctor`: finds wrong IDs, crashes waiting to happen, common policy problems and secret keys left in the code

It only writes files inside your project: the generated folder, the app ID in `app.json`, `AndroidManifest.xml` or `Info.plist`, `index.html`, and `ads.txt`. It installs nothing by itself and makes no network requests, except to your own site when you use `--site`.

The code is generated into your project. You own it and can edit it. Ad revenue goes straight to your own Google account: addmememark takes no share, has no dependencies and sends no data anywhere.

## Requirements

Node 20+. Expo apps need React Native 0.86+ and a development build, because Expo Go cannot run AdMob. Flutter apps need Flutter 3.38.1+. Bare React Native and desktop apps are not supported.

`doctor` catches common mistakes. It does not guarantee approval by Google.

addmememark is not affiliated with or endorsed by Google. AdMob and AdSense are trademarks of Google LLC.

Problems or ideas: [open an issue](https://github.com/wjd95482/addmememark/issues). MIT license.
