# Elnora

A digital answer booklet and tome-based test maker for Android. Forge a tome with a name, emblem, question count and answer-option count, then give each question an answer, a text note and a drawing. Everything is stored on the device and works offline.

## Install

Download the APK from [Releases](https://github.com/GrollynTroll/Elnor/releases/latest) and open it on your Android phone.

## Build it yourself

```
npm install
npm run dev     # run in the browser
npm test        # tests
npm run build   # typecheck and production build
```

## Built with

Capacitor, React, TypeScript, Vite, [perfect-freehand](https://github.com/steveruizok/perfect-freehand), idb and lucide-react.

## Release a new version

```
git tag v1.0.0
git push origin v1.0.0
```

The release workflow tests, builds, signs and publishes the APK. It needs the Actions secrets `ELNOR_KEYSTORE_BASE64`, `ELNOR_KEYSTORE_PASSWORD`, `ELNOR_KEY_ALIAS` and `ELNOR_KEY_PASSWORD`. Keep a backup of the signing key: updates only install over an app signed with the same key.

## Security

See the [security policy](SECURITY.md).

## License

Copyright (c) 2026 GrollynTroll. All rights reserved. You may use the official releases for free, but not copy, change or share the code without permission. See [LICENSE](LICENSE).
