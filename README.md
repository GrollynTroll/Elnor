<h1 align="center">
  <br>
  <img src="public/favicon.svg" alt="Elnora logo" width="160">
  <br>
  <b>Elnora</b>
  <br>
</h1>

<h4 align="center">An Android app for making tests and filling in your answers.</h4>

<p align="center">
  <a href="https://github.com/GrollynTroll/Elnor/releases/latest"><img src="https://img.shields.io/github/v/release/GrollynTroll/Elnor?color=E3B04B&labelColor=1B1533" alt="Latest release"></a>
  <a href="https://github.com/GrollynTroll/Elnor/actions/workflows/ci.yml"><img src="https://github.com/GrollynTroll/Elnor/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <img src="https://img.shields.io/badge/platform-Android-E3B04B?labelColor=1B1533" alt="Platform: Android">
  <img src="https://img.shields.io/badge/works-offline-E3B04B?labelColor=1B1533" alt="Works offline">
</p>

- [What you can do](#what-you-can-do)
- [Install](#install)
- [How to build](#how-to-build)
- [Built with](#built-with)
- [Security](#security)
- [License](#license)

## What you can do

- Make a test with its own name and icon.
- Choose how many questions it has and how many answer options each one gets.
- Mark your answers, type notes and draw on any question.
- Use it without internet. Everything is saved on your phone.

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

Elnora is written in TypeScript with React and Vite, and Capacitor turns it into an Android app. Drawing uses [perfect-freehand](https://github.com/steveruizok/perfect-freehand), storage uses idb and the icons come from Lucide.

## Security

See the [security policy](SECURITY.md).

## License

Copyright (c) 2026 GrollynTroll. All rights reserved. You may use the official releases for free, but not copy, change or share the code without permission. See [LICENSE](LICENSE).
