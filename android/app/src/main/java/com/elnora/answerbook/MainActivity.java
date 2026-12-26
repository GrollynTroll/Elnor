package com.elnora.answerbook;

import android.app.UiModeManager;
import android.content.ComponentName;
import android.content.pm.PackageManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Rect;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.view.View;
import android.view.ViewTreeObserver;

import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsAnimationCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

import java.util.List;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    /** Only a safety net if the WebView never reports its first branded frame. */
    private static final long SPLASH_FAILSAFE_MS = 5000;
    /** Comfortably longer than the system's own splash exit animation. */
    private static final long SPLASH_EXIT_MS = 1500;
    private static final int MAX_TEXT_ZOOM = 115;

    /** Native copy of the theme chosen inside Elnora, readable before the WebView exists. */
    private static final String THEME_PREFS = "elnora.native";
    private static final String THEME_KEY = "theme";

    private AppUpdater updater;
    private boolean lightTheme = false;
    private boolean christmasTheme = true;
    /**
     * False only during a launch with no saved native theme (first run after install or update).
     * The system splash may not match then, so night mode is left alone until it is gone.
     */
    private boolean themeKnownAtLaunch = true;
    private volatile boolean introReady = false;
    private boolean imeAnimationRunning = false;
    private Boolean lastImeVisible = null;
    private int navigationBarInsetPx = 0;

    private static String readAppTheme(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(THEME_PREFS, MODE_PRIVATE);
        String theme = prefs.getString(THEME_KEY, "christmas");
        return "light".equals(theme) || "dark".equals(theme) ? theme : "christmas";
    }

    private static boolean readLightTheme(Context context) {
        return "light".equals(readAppTheme(context));
    }

    private static boolean readChristmasTheme(Context context) {
        return "christmas".equals(readAppTheme(context));
    }

    private int launchThemeResource() {
        if (christmasTheme) return R.style.AppTheme_NoActionBarLaunch_Christmas;
        return lightTheme ? R.style.AppTheme_NoActionBarLaunch_Light : R.style.AppTheme_NoActionBarLaunch_Dark;
    }

    @Override
    protected void attachBaseContext(Context base) {
        // Night mode follows Elnora's theme, never the Android system theme.
        AppCompatDelegate.setDefaultNightMode(
            readLightTheme(base) ? AppCompatDelegate.MODE_NIGHT_NO : AppCompatDelegate.MODE_NIGHT_YES
        );
        super.attachBaseContext(base);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        lightTheme = readLightTheme(this);
        christmasTheme = readChristmasTheme(this);
        themeKnownAtLaunch = getSharedPreferences(THEME_PREFS, MODE_PRIVATE).contains(THEME_KEY);
        setTheme(launchThemeResource());
        // Must run before super.onCreate. Holds the native launch screen until the
        // WebView confirms that its already-running intro has reached a rendered frame.
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        splash.setKeepOnScreenCondition(() -> !introReady);
        // Taking over the splash view lets Android draw it again over the first app frame. That
        // is invisible when the colors match, but not when the theme was unknown at launch.
        if (themeKnownAtLaunch) {
            splash.setOnExitAnimationListener(provider -> provider.remove());
        }

        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        new Handler(Looper.getMainLooper()).postDelayed(() -> introReady = true, SPLASH_FAILSAFE_MS);

        final WebView webView = getBridge().getWebView();
        // SystemBars insets handling is disabled in capacitor.config.ts. This decor-root
        // listener is therefore the single owner of native insets and sees the original
        // IME values before they are filtered for Chromium/WebView.
        final View decorView = getWindow().getDecorView();
        applyElnoraTheme();
        updater = new AppUpdater(this, webView);

        // Lets the page choose a wider layout on tablets (see app-ui/fit.html).
        webView.getSettings().setUseWideViewPort(true);
        // Very large system font sizes push controls off small screens.
        webView.getSettings().setTextZoom(Math.min(webView.getSettings().getTextZoom(), MAX_TEXT_ZOOM));

        ViewCompat.setOnApplyWindowInsetsListener(decorView, (view, windowInsets) -> {
            if (!imeAnimationRunning) {
                Integer legacyBottom = Build.VERSION.SDK_INT < Build.VERSION_CODES.R
                    ? getLegacyKeyboardOcclusion(decorView)
                    : null;
                publishInsets(webView, decorView, windowInsets, legacyBottom);
            }
            // Keep the WebView in its original full-window layout and prevent Chromium 139+
            // from independently resizing/panning its visual viewport for the same IME.
            return insetsForWebView(windowInsets);
        });

        // onApplyWindowInsets is delivered with the animation's end state. The animation
        // callback provides the actual per-frame state, so do not publish that end state
        // before the animation begins.
        ViewCompat.setWindowInsetsAnimationCallback(
            decorView,
            new WindowInsetsAnimationCompat.Callback(
                WindowInsetsAnimationCompat.Callback.DISPATCH_MODE_CONTINUE_ON_SUBTREE
            ) {
                @Override
                public void onPrepare(WindowInsetsAnimationCompat animation) {
                    super.onPrepare(animation);
                    if ((animation.getTypeMask() & WindowInsetsCompat.Type.ime()) != 0) {
                        imeAnimationRunning = true;
                    }
                }

                @Override
                public WindowInsetsCompat onProgress(
                    WindowInsetsCompat windowInsets,
                    List<WindowInsetsAnimationCompat> runningAnimations
                ) {
                    publishInsets(webView, decorView, windowInsets, null);
                    return insetsForWebView(windowInsets);
                }

                @Override
                public void onEnd(WindowInsetsAnimationCompat animation) {
                    super.onEnd(animation);
                    if ((animation.getTypeMask() & WindowInsetsCompat.Type.ime()) != 0) {
                        imeAnimationRunning = false;
                        ViewCompat.requestApplyInsets(decorView);
                    }
                }
            }
        );

        // Android 8–10 do not expose reliable native IME insets. Read the visible
        // window frame instead of assuming a keyboard height.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            decorView.getViewTreeObserver().addOnGlobalLayoutListener(
                new ViewTreeObserver.OnGlobalLayoutListener() {
                    @Override
                    public void onGlobalLayout() {
                        int keyboardBottomPx = getLegacyKeyboardOcclusion(decorView);
                        publishInsets(
                            webView,
                            decorView,
                            ViewCompat.getRootWindowInsets(decorView),
                            keyboardBottomPx
                        );
                    }
                }
            );
        }

        ViewCompat.requestApplyInsets(decorView);

        // The first insets pass can run before the page has loaded. The page calls this once it
        // is listening, so the CSS variables are never left unset.
        webView.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void setTheme(String theme) {
                if (!"light".equals(theme) && !"dark".equals(theme) && !"christmas".equals(theme)) return;
                runOnUiThread(() -> {
                    getSharedPreferences(THEME_PREFS, MODE_PRIVATE).edit().putString(THEME_KEY, theme).apply();
                    lightTheme = "light".equals(theme);
                    christmasTheme = "christmas".equals(theme);
                    applyElnoraTheme();
                });
            }

            @JavascriptInterface
            public int windowWidthDp() {
                return getResources().getConfiguration().screenWidthDp;
            }

            @JavascriptInterface
            public void installUpdate(String url) {
                runOnUiThread(() -> updater.start(url));
            }

            @JavascriptInterface
            public void requestInsets() {
                runOnUiThread(() -> ViewCompat.requestApplyInsets(decorView));
            }

            @JavascriptInterface
            public void introReady() {
                // Called only after the intro's playing state has been committed and
                // two WebView frames have elapsed. Wait for the corresponding draw.
                runOnUiThread(() -> webView.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                    @Override
                    public void onComplete(long requestId) {
                        introReady = true;
                        decorView.invalidate();
                        if (!themeKnownAtLaunch) {
                            decorView.postDelayed(() -> {
                                themeKnownAtLaunch = true;
                                applyElnoraTheme();
                            }, SPLASH_EXIT_MS);
                        }
                    }
                }));
            }
        }, "ElnoraNative");

        // System Back is decided by the page, which knows about its own layers: keyboard, then the
        // top-most popup or menu, then nested screens, then the library. Only when the page
        // reports that nothing is left to close does the activity finish.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                webView.evaluateJavascript(
                    "(function () { try { return !!(window.elnoraHandleBack && window.elnoraHandleBack()); }"
                        + " catch (e) { return false; } })()",
                    value -> {
                        if (!"true".equals(value)) {
                            finish();
                        }
                    }
                );
            }
        });
    }

    /** Folding, unfolding and split screen change the width without restarting the activity. */
    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        getBridge().getWebView().evaluateJavascript("window.elnoraFit && window.elnoraFit()", null);
        ViewCompat.requestApplyInsets(getWindow().getDecorView());
    }

    /** How much the page is scaled up. Keep in step with app-ui/fit.html. */
    private float fitScale() {
        int width = getResources().getConfiguration().screenWidthDp;
        if (width < 600) return 1f;
        return width / (float) Math.round(Math.min(640f, Math.max(480f, width / 1.5f)));
    }

    @Override
    public void onResume() {
        super.onResume();
        if (updater != null) updater.onResume();
    }

    /**
     * Points the launcher at the icon for the current theme. Done when the app leaves the
     * screen, because some launchers close an app whose icon changes while it is open.
     */
    private void syncLauncherIcon() {
        String theme = readAppTheme(this);
        String wanted = "light".equals(theme) ? "IconLight" : "dark".equals(theme) ? "IconDark" : "IconChristmas";
        // Enable the new entry first, so there is never a moment without a launcher icon.
        setIcon(wanted, true);
        for (String name : new String[] {"IconChristmas", "IconDark", "IconLight"}) {
            if (!name.equals(wanted)) setIcon(name, false);
        }
    }

    private void setIcon(String name, boolean on) {
        ComponentName component = new ComponentName(getPackageName(), "com.elnora.answerbook." + name);
        int state = on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED
            : PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
        if (getPackageManager().getComponentEnabledSetting(component) != state) {
            getPackageManager().setComponentEnabledSetting(component, state, PackageManager.DONT_KILL_APP);
        }
    }

    @Override
    public void onStop() {
        super.onStop();
        if (!isChangingConfigurations()) syncLauncherIcon();
    }

    /** Applies the saved Elnora theme to every native surface, now and for the next launch. */
    private void applyElnoraTheme() {
        int background = ContextCompat.getColor(this,
            lightTheme ? R.color.elnora_bg_light :
            christmasTheme ? R.color.elnora_bg_christmas : R.color.elnora_bg_dark);
        getWindow().setBackgroundDrawable(new ColorDrawable(background));
        getBridge().getWebView().setBackgroundColor(background);

        WindowInsetsControllerCompat bars =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setAppearanceLightStatusBars(lightTheme);
        bars.setAppearanceLightNavigationBars(lightTheme);

        if (!themeKnownAtLaunch) return;
        AppCompatDelegate.setDefaultNightMode(
            lightTheme ? AppCompatDelegate.MODE_NIGHT_NO : AppCompatDelegate.MODE_NIGHT_YES
        );

        // Android 12+: the system draws the next splash before this process runs, so
        // the choice has to be registered with the system ahead of time.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            UiModeManager uiMode = (UiModeManager) getSystemService(Context.UI_MODE_SERVICE);
            uiMode.setApplicationNightMode(lightTheme ? UiModeManager.MODE_NIGHT_NO : UiModeManager.MODE_NIGHT_YES);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getSplashScreen().setSplashScreenTheme(
                launchThemeResource()
            );
        }
    }

    /**
     * Return system-bar and IME insets to the WebView as zero because Elnora applies
     * safe-area and keyboard boundaries in CSS. Returning zero (not CONSUMED) preserves
     * future inset recalculation while keeping Chromium's visual viewport stable.
     */
    private WindowInsetsCompat insetsForWebView(WindowInsetsCompat insets) {
        return new WindowInsetsCompat.Builder(insets)
            .setInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout(),
                Insets.NONE
            )
            .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
            .setVisible(WindowInsetsCompat.Type.ime(), false)
            .build();
    }

    /**
     * Publishes the distance between the WebView's bottom edge and the keyboard's
     * top edge, in CSS pixels. IME geometry is updated every animation frame, but
     * the focus-reveal event is emitted only when keyboard visibility changes.
     */
    private void publishInsets(
        WebView webView,
        View decorView,
        WindowInsetsCompat windowInsets,
        Integer legacyKeyboardBottomPx
    ) {
        boolean imeVisible;
        int imeBottomPx;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && windowInsets != null) {
            imeVisible = windowInsets.isVisible(WindowInsetsCompat.Type.ime());
            imeBottomPx = imeVisible
                ? windowInsets.getInsets(WindowInsetsCompat.Type.ime()).bottom
                : 0;
        } else {
            imeBottomPx = Math.max(0, legacyKeyboardBottomPx != null ? legacyKeyboardBottomPx : 0);
            imeVisible = imeBottomPx > 0;
        }

        Insets safeInsets = windowInsets == null
            ? Insets.NONE
            : windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
        if (windowInsets != null) {
            navigationBarInsetPx = windowInsets.getInsets(
                WindowInsetsCompat.Type.navigationBars()
            ).bottom;
        }

        float density = decorView.getResources().getDisplayMetrics().density;
        float pxScale = (density > 0 ? density : 1f) * fitScale();
        int imeBottomCssPx = (int) Math.ceil(imeBottomPx / pxScale);
        int safeTopCssPx = (int) Math.ceil(safeInsets.top / pxScale);
        int safeRightCssPx = (int) Math.ceil(safeInsets.right / pxScale);
        int safeBottomCssPx = (int) Math.ceil(safeInsets.bottom / pxScale);
        int safeLeftCssPx = (int) Math.ceil(safeInsets.left / pxScale);

        boolean visibilityChanged = lastImeVisible == null
            ? imeVisible
            : lastImeVisible != imeVisible;
        lastImeVisible = imeVisible;

        String visibilityEvent = visibilityChanged
            ? "document.dispatchEvent(new Event('elnora:ime')); "
            : "";

        String script = String.format(
            Locale.US,
            "(() => { const root = document.documentElement; "
                + "root.dataset.androidImeInsets = 'true'; "
                + "root.dataset.imeOpen = '%s'; "
                + "root.style.setProperty('--ime-bottom-inset', '%dpx'); "
                + "root.style.setProperty('--safe-area-inset-top', '%dpx'); "
                + "root.style.setProperty('--safe-area-inset-right', '%dpx'); "
                + "root.style.setProperty('--safe-area-inset-bottom', '%dpx'); "
                + "root.style.setProperty('--safe-area-inset-left', '%dpx'); "
                + "%s"
                + "})();",
            imeVisible ? "true" : "false",
            imeBottomCssPx,
            safeTopCssPx,
            safeRightCssPx,
            safeBottomCssPx,
            safeLeftCssPx,
            visibilityEvent
        );
        webView.evaluateJavascript(script, null);
    }

    /**
     * Back-compat keyboard detection for Android 8–10. The visible display frame
     * ends where the keyboard begins; subtract the navigation-bar inset so the
     * popup is not unnecessarily lifted when the keyboard is closed.
     */
    private int getLegacyKeyboardOcclusion(View decorView) {
        Rect visibleFrame = new Rect();
        decorView.getWindowVisibleDisplayFrame(visibleFrame);

        int[] rootLocation = new int[2];
        decorView.getLocationOnScreen(rootLocation);
        int visibleBottomInRoot = visibleFrame.bottom - rootLocation[1];
        int obscuredBottom = Math.max(0, decorView.getHeight() - visibleBottomInRoot);
        return Math.max(0, obscuredBottom - navigationBarInsetPx);
    }
}
