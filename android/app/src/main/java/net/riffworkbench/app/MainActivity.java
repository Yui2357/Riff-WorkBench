package net.riffworkbench.app;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.TextView;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;
import java.io.ByteArrayInputStream;
import java.util.Collections;

/** Local web assets only; no JavaScript bridge and no native copy of the DSP. */
public final class MainActivity extends Activity {
    private static final int MICROPHONE = 101;
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;
    private PermissionRequest pending;
    private boolean foreground;
    private boolean runtimePrompt;

    private static boolean local(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost())
            && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        // The web build targets Chromium 111+. Older OS images may ship a much
        // older independently updatable WebView; do not leave them on a blank page.
        PackageInfo provider = WebView.getCurrentWebViewPackage();
        int webViewMajor = 0;
        if (provider != null && provider.versionName != null) {
            try { webViewMajor = Integer.parseInt(provider.versionName.split("\\.")[0]); }
            catch (NumberFormatException ignored) { /* show the update instruction */ }
        }
        if (webViewMajor < 111) {
            TextView notice = new TextView(this);
            notice.setText("Riff Workbench\n\nAndroid System WebViewを更新してください。\nバージョン111以降が必要です。\n現在のバージョン: " + (provider == null ? "不明" : provider.versionName));
            notice.setTextSize(20);
            int padding = Math.round(24 * getResources().getDisplayMetrics().density);
            notice.setPadding(padding, padding, padding, padding);
            setContentView(notice);
            return;
        }
        web = new WebView(this);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClientCompat() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (local(request.getUrl())) {
                    WebResourceResponse response = loader.shouldInterceptRequest(request.getUrl());
                    if (response != null) return response;
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !local(request.getUrl());
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    String[] resources = request.getResources();
                    if (!foreground || !local(request.getOrigin()) || resources.length != 1
                        || !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0])) {
                        request.deny(); return;
                    }
                    if (pending != null) pending.deny();
                    pending = request;
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) finishPermission(true);
                    else {
                        runtimePrompt = true;
                        requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MICROPHONE);
                    }
                });
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                runOnUiThread(() -> { if (pending == request) pending = null; });
            }
        });
        FrameLayout container = new FrameLayout(this);
        container.addView(web, new FrameLayout.LayoutParams(-1, -1));
        container.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        setContentView(container);
        web.loadUrl("https://" + HOST + "/assets/riff/index.html");
    }
    private void finishPermission(boolean granted) {
        PermissionRequest request = pending;
        pending = null;
        if (request == null) return;
        if (granted && foreground) request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
        else request.deny();
    }
    @Override public void onRequestPermissionsResult(int code, String[] names, int[] grants) {
        super.onRequestPermissionsResult(code, names, grants);
        if (code == MICROPHONE) {
            runtimePrompt = false;
            boolean granted = grants.length == 1 && grants[0] == PackageManager.PERMISSION_GRANTED;
            if (!granted || foreground) finishPermission(granted);
            // If the permission window paused us, onResume completes the user's request.
        }
    }
    @Override protected void onResume() {
        super.onResume(); foreground = true; if (web != null) web.onResume();
        if (!runtimePrompt && pending != null && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) finishPermission(true);
    }
    @Override protected void onPause() {
        foreground = false; if (!runtimePrompt) finishPermission(false);
        if (web != null) {
            // The production tuner and metronome already stop and release on pagehide.
            // A runtime permission dialog is part of the user's original start
            // request; a real background transition is handled in onStop.
            if (!runtimePrompt) stopWebAudio();
            web.onPause();
        }
        super.onPause();
    }
    @Override protected void onStop() {
        finishPermission(false);
        stopWebAudio();
        super.onStop();
    }
    private void stopWebAudio() {
        if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('pagehide'))", null);
    }
    @Override protected void onDestroy() {
        finishPermission(false);
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
}
