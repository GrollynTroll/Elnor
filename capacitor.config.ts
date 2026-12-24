import type { CapacitorConfig } from '@capacitor/cli';


// The appId is the permanent identity of the app. Never change it:
// Android treats a different id as a different app and will not update in place.
const config: CapacitorConfig = {
  appId: 'com.elnora.answerbook',
  appName: 'Elnora',
  webDir: 'dist',
  // Native launch/window colors follow the theme saved inside Elnora (see MainActivity).
  android: { allowMixedContent: false },
  plugins: {
    SystemBars: {
      // MainActivity owns insets at the decor root so it can read IME insets
      // before they are filtered for the WebView. SystemBars still manages bar styles.
      insetsHandling: 'disable',
    },
  },
};

export default config;
