<h1 align="center">
  <br>
  <img src="public/favicon.svg" alt="Elnora logo" width="160">
  <br>
  <b>Elnora</b>
  <br>
</h1>

<h4 align="center">A digital answer booklet and tome-based test maker for Android.</h4>

<p align="center">
  <a href="https://github.com/GrollynTroll/Elnor/releases/latest"><img src="https://img.shields.io/github/v/release/GrollynTroll/Elnor?color=E3B04B&labelColor=1B1533" alt="Latest release"></a>
  <a href="https://github.com/GrollynTroll/Elnor/actions/workflows/ci.yml"><img src="https://github.com/GrollynTroll/Elnor/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <img src="https://img.shields.io/badge/platform-Android-E3B04B?labelColor=1B1533" alt="Platform: Android">
  <img src="https://img.shields.io/badge/works-offline-E3B04B?labelColor=1B1533" alt="Works offline">
</p>

<p align="center">
  <a href="#features">Features</a> |
  <a href="#install">Install</a> |
  <a href="#how-to-build">How to build</a> |
  <a href="#built-with">Built with</a> |
  <a href="#releasing">Releasing</a> |
  <a href="#security">Security</a> |
  <a href="#license">License</a>
</p>

Forge a tome with a name, emblem, question count and answer-option count, then give each question an answer, a text note and a drawing.

> [!IMPORTANT]
> Everything is stored **on your device**. Elnora works offline.

## Features

| What | Details |
|---|---|
| 📖 Tomes | Choose a name, emblem, question count and answer-option count |
| ✅ Answers | Give each question an answer |
| 📝 Notes | Add a text note to any question |
| ✏️ Drawings | Draw on each question |
| 📴 Offline | All data stays on the device |

## Install

1. Download the APK from [**Releases**](https://github.com/GrollynTroll/Elnor/releases/latest).
2. Open it on your Android phone.

## How to build

```bash
npm install
npm run dev     # run in the browser
npm test        # tests
npm run build   # typecheck and production build
```

## Built with

| Piece | Used |
|---|---|
| App shell | Capacitor |
| Interface | React, TypeScript, lucide-react |
| Build | Vite |
| Drawing | [perfect-freehand](https://github.com/steveruizok/perfect-freehand) |
| Storage | idb |

## Releasing

```bash
git tag v1.0.0   # use the new version number
git push origin v1.0.0
```

The release workflow tests, builds, signs and publishes the APK. It needs these Actions secrets:

- `ELNOR_KEYSTORE_BASE64`
- `ELNOR_KEYSTORE_PASSWORD`
- `ELNOR_KEY_ALIAS`
- `ELNOR_KEY_PASSWORD`

> [!WARNING]
> Keep a backup of the signing key. Updates only install over an app signed with the same key.

## Security

See the [security policy](SECURITY.md).

## License

Copyright (c) 2026 GrollynTroll. All rights reserved. You may use the official releases for free, but not copy, change or share the code without permission. See [LICENSE](LICENSE).
