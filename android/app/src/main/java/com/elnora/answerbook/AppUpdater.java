package com.elnora.answerbook;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.provider.Settings;
import android.webkit.WebView;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.FileProvider;
import androidx.lifecycle.Lifecycle;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;

/**
 * Downloads an official Elnora release and hands it to Android's installer, which asks the user to
 * confirm. Android only installs it over this app if it is signed with the same key.
 */
final class AppUpdater {

    private static final String RELEASES = "https://github.com/GrollynTroll/Elnora/releases/download/";

    private final AppCompatActivity activity;
    private final WebView webView;
    private boolean downloading = false;
    /** A finished download waiting for the app to come back to the foreground. */
    private File pending = null;

    AppUpdater(AppCompatActivity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    /** Must be called on the UI thread. */
    void start(String url) {
        if (downloading) return;
        if (url == null || !url.regionMatches(true, 0, RELEASES, 0, RELEASES.length())) {
            report("failed", 0);
            return;
        }
        if (!activity.getPackageManager().canRequestPackageInstalls()) {
            report("permission", 0);
            try {
                activity.startActivity(new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())
                ));
            } catch (RuntimeException e) {
                report("failed", 0);
            }
            return;
        }
        downloading = true;
        pending = null;
        report("downloading", 0);
        new Thread(() -> download(url)).start();
    }

    /** Must be called on the UI thread. */
    void onResume() {
        if (pending != null) install(pending);
    }

    private void download(String url) {
        HttpURLConnection connection = null;
        try {
            File folder = new File(activity.getCacheDir(), "update");
            if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("No download folder");
            File apk = new File(folder, "elnora.apk");

            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(30000);
            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) throw new IOException("Download refused");

            long total = connection.getContentLengthLong();
            long done = 0;
            int shown = 0;
            try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(apk)) {
                byte[] buffer = new byte[65536];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    done += read;
                    int percent = total > 0 ? (int) (done * 100 / total) : 0;
                    if (percent != shown) {
                        shown = percent;
                        activity.runOnUiThread(() -> report("downloading", percent));
                    }
                }
            }
            if (total > 0 && done != total) throw new IOException("Incomplete download");

            PackageInfo info = activity.getPackageManager().getPackageArchiveInfo(apk.getPath(), 0);
            if (info == null || !activity.getPackageName().equals(info.packageName)) {
                throw new IOException("Not an Elnora package");
            }
            activity.runOnUiThread(() -> {
                downloading = false;
                install(apk);
            });
        } catch (IOException | RuntimeException e) {
            activity.runOnUiThread(() -> {
                downloading = false;
                report("failed", 0);
            });
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private void install(File apk) {
        // Android blocks opening the installer from the background.
        if (!activity.getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED)) {
            pending = apk;
            return;
        }
        pending = null;
        try {
            Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".fileprovider", apk);
            activity.startActivity(new Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
            report("installing", 100);
        } catch (RuntimeException e) {
            report("failed", 0);
        }
    }

    private void report(String phase, int percent) {
        webView.evaluateJavascript(
            String.format(Locale.US, "window.elnoraUpdate && window.elnoraUpdate('%s', %d);", phase, percent),
            null
        );
    }
}
