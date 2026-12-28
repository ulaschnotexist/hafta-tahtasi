package com.weekkit.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.auth.api.signin.GoogleSignInStatusCodes;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.tasks.Task;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends Activity {
    private static final String TAG = "weekKit";
    private static final String SITE_HOST = "ulaschnotexist.github.io";
    private static final String SITE_PREFIX = "/hafta-tahtasi/";
    private static final String BASE_URL = "https://" + SITE_HOST + SITE_PREFIX;
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final int GOOGLE_SIGN_IN_REQUEST = 1002;

    private WebView webView;
    private View rootView;
    private ValueCallback<Uri[]> filePathCallback;
    private long lastAuthRequestAt = 0L;
    private boolean googleSignInActive = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.parseColor("#F3EEE3"));
        getWindow().setNavigationBarColor(Color.parseColor("#171512"));
        // Durum çubuğu açık zemin + koyu ikon; gezinme çubuğu koyu (altbilgiyle kesintisiz).
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);

        FrameLayout root = new FrameLayout(this);
        root.setLayoutParams(new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.setBackgroundColor(Color.parseColor("#F3EEE3"));
        rootView = root;

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#F3EEE3"));
        root.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " weekKitAndroid/2.0");
        settings.setSupportMultipleWindows(false);

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
        webView.setWebViewClient(new WeekKitWebViewClient());
        webView.setWebChromeClient(new WeekKitChromeClient());
        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                // Blob/dosya dışa aktarmaları JS köprüsüyle kaydedilir; kalan bağlantılar tarayıcıda açılır.
                if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) {
                    openExternal(url);
                }
            }
        });

        String startUrl = initialUrl(getIntent());
        webView.loadUrl(startUrl);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (webView != null) {
            String url = initialUrl(intent);
            String current = webView.getUrl();
            if (current == null || !current.equals(url)) webView.loadUrl(url);
        }
    }

    private String initialUrl(Intent intent) {
        if (intent != null && intent.getData() != null) {
            Uri data = intent.getData();
            if (isSiteUri(data)) {
                String path = data.getPath();
                if (path == null || path.equals("/hafta-tahtasi") || path.equals(SITE_PREFIX)) {
                    return BASE_URL + "index.html";
                }
                return data.toString();
            }
        }
        return BASE_URL + "index.html";
    }

    private static boolean isSiteUri(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        if (scheme == null) return false;
        boolean https = scheme.equals("https") || scheme.equals("http");
        if (!https) return false;
        String host = uri.getHost();
        if (!SITE_HOST.equalsIgnoreCase(host)) return false;
        String path = uri.getPath();
        return path != null && path.startsWith(SITE_PREFIX);
    }

    private void openExternal(String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Bağlantı açılamadı", Toast.LENGTH_SHORT).show();
        }
    }

    private class WeekKitWebViewClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null || !isSiteUri(uri)) return null;
            String path = uri.getPath();
            if (path == null) return null;
            String relative = path.substring(SITE_PREFIX.length());
            if (relative.isEmpty() || relative.endsWith("/")) relative += "index.html";
            if (relative.contains("..")) return null;
            try {
                InputStream stream = getAssets().open("www/" + relative);
                String mime = mimeFor(relative);
                String encoding = mime.startsWith("text/") || mime.equals("application/javascript") || mime.equals("application/json") || mime.equals("image/svg+xml") ? "utf-8" : null;
                Map<String, String> headers = new HashMap<>();
                headers.put("Cache-Control", "no-cache");
                headers.put("Access-Control-Allow-Origin", "*");
                return new WebResourceResponse(mime, encoding, 200, "OK", headers, stream);
            } catch (IOException e) {
                return null;
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null) return false;
            String scheme = uri.getScheme();
            if (scheme == null) return false;
            if (isSiteUri(uri)) {
                if (uri.getPath() != null && (uri.getPath().equals("/hafta-tahtasi") || uri.getPath().equals(SITE_PREFIX))) {
                    webView.loadUrl(BASE_URL + "index.html" + (uri.getQuery() != null ? "?" + uri.getQuery() : ""));
                    return true;
                }
                return false;
            }
            if (scheme.equals("http") || scheme.equals("https") || scheme.equals("mailto") || scheme.equals("tel")) {
                openExternal(uri.toString());
                return true;
            }
            return true;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            Log.d(TAG, "Page finished: " + url);
        }
    }

    private class WeekKitChromeClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(null);
                filePathCallback = null;
            }
            filePathCallback = callback;
            String[] accept = params.getAcceptTypes();
            boolean wantsImage = false;
            boolean wantsJson = false;
            if (accept != null) {
                for (String a : accept) {
                    if (a == null) continue;
                    String lower = a.toLowerCase(Locale.US);
                    if (lower.contains("image")) wantsImage = true;
                    if (lower.contains("json")) wantsJson = true;
                }
            }
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            if (wantsImage && !wantsJson) {
                intent.setType("image/*");
            } else if (wantsJson) {
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain", "application/octet-stream"});
            } else {
                intent.setType("*/*");
            }
            try {
                startActivityForResult(intent, FILE_CHOOSER_REQUEST);
            } catch (ActivityNotFoundException e) {
                filePathCallback = null;
                callback.onReceiveValue(null);
                return false;
            }
            return true;
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage msg) {
            Log.d(TAG, "console: " + msg.message() + " @" + msg.sourceId() + ":" + msg.lineNumber());
            return true;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == GOOGLE_SIGN_IN_REQUEST) {
            googleSignInActive = false;
            try {
                Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(data);
                GoogleSignInAccount account = task.getResult(ApiException.class);
                String idToken = account == null ? null : account.getIdToken();
                if (idToken == null || idToken.isEmpty()) {
                    sendAuthResult(null, "auth/gis-error");
                } else {
                    sendAuthResult(idToken, null);
                }
            } catch (ApiException e) {
                int code = e.getStatus().getStatusCode();
                Log.e(TAG, "Google sign-in failed: " + code + " " + e.getMessage());
                if (code == GoogleSignInStatusCodes.SIGN_IN_CANCELLED || code == CommonStatusCodes.CANCELED) {
                    sendAuthResult(null, "auth/popup-closed-by-user");
                } else if (code == CommonStatusCodes.NETWORK_ERROR) {
                    sendAuthResult(null, "auth/network-request-failed");
                } else if (code == CommonStatusCodes.DEVELOPER_ERROR) {
                    sendAuthResult(null, "auth/android-config-error");
                } else {
                    sendAuthResult(null, "auth/gis-error");
                }
            } catch (Exception e) {
                Log.e(TAG, "Google sign-in error", e);
                sendAuthResult(null, "auth/gis-error");
            }
            return;
        }
        if (requestCode != FILE_CHOOSER_REQUEST) return;
        if (filePathCallback == null) return;
        Uri[] results = null;
        if (resultCode == RESULT_OK && data != null) {
            ClipData clipData = data.getClipData();
            if (clipData != null && clipData.getItemCount() > 0) {
                int count = Math.min(clipData.getItemCount(), 5);
                List<Uri> uris = new ArrayList<>();
                for (int i = 0; i < count; i++) {
                    Uri uri = clipData.getItemAt(i).getUri();
                    if (uri != null) uris.add(uri);
                }
                results = uris.toArray(new Uri[0]);
            } else if (data.getData() != null) {
                results = new Uri[]{data.getData()};
            }
        }
        filePathCallback.onReceiveValue(results);
        filePathCallback = null;
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.setWebChromeClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private static String mimeFor(String path) {
        String lower = path.toLowerCase(Locale.US);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".ttf")) return "font/ttf";
        if (lower.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    private class AndroidBridge {
        @JavascriptInterface
        public String getPlatform() {
            return "android";
        }

        @JavascriptInterface
        public String getAppVersion() {
            return BuildConfig.VERSION_NAME;
        }

        @JavascriptInterface
        public boolean copyToClipboard(String text) {
            try {
                runOnUiThread(() -> {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("weekKit", text));
                });
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void saveFile(String base64, String mime, String filename) {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                saveToDownloads(bytes, mime == null || mime.isEmpty() ? "application/octet-stream" : mime, filename);
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "İndirilenler'e kaydedildi: " + filename, Toast.LENGTH_LONG).show());
            } catch (Exception e) {
                Log.e(TAG, "saveFile failed", e);
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Dosya kaydedilemedi", Toast.LENGTH_LONG).show());
            }
        }

        @JavascriptInterface
        public void setTheme(final boolean dark) {
            runOnUiThread(() -> {
                int surface = Color.parseColor(dark ? "#12110e" : "#F3EEE3");
                int nav = Color.parseColor(dark ? "#0b0a08" : "#171512");
                getWindow().setStatusBarColor(surface);
                getWindow().setNavigationBarColor(nav);
                getWindow().getDecorView().setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
                if (webView != null) webView.setBackgroundColor(surface);
                if (rootView != null) rootView.setBackgroundColor(surface);
            });
        }

        @JavascriptInterface
        public void signInWithGoogle() {
            runOnUiThread(() -> {
                long now = System.currentTimeMillis();
                if (now - lastAuthRequestAt < 800 || googleSignInActive) return;
                lastAuthRequestAt = now;
                performGoogleSignIn();
            });
        }
    }

    private void saveToDownloads(byte[] bytes, String mime, String filename) throws IOException {
        if (android.os.Build.VERSION.SDK_INT >= 29) {
            ContentResolver resolver = getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
            values.put(MediaStore.Downloads.MIME_TYPE, mime);
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            Uri collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
            Uri item = resolver.insert(collection, values);
            if (item == null) throw new IOException("MediaStore insert failed");
            try (OutputStream out = resolver.openOutputStream(item)) {
                if (out == null) throw new IOException("No output stream");
                out.write(bytes);
            }
            values.clear();
            values.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(item, values, null, null);
            return;
        }
        File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) dir = getFilesDir();
        if (!dir.exists()) dir.mkdirs();
        File outFile = new File(dir, filename);
        try (FileOutputStream out = new FileOutputStream(outFile)) {
            out.write(bytes);
        }
    }

    private void performGoogleSignIn() {
        String clientId = BuildConfig.GOOGLE_WEB_CLIENT_ID;
        if (clientId == null || clientId.isEmpty()) {
            sendAuthResult(null, "auth/not-configured");
            return;
        }
        try {
            GoogleSignInOptions options = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                    .requestIdToken(clientId)
                    .requestEmail()
                    .requestProfile()
                    .build();
            GoogleSignInClient client = GoogleSignIn.getClient(this, options);
            googleSignInActive = true;
            // Önceki oturum bilgisini temizleyip her seferinde hesap seçiciyi aç.
            client.signOut().addOnCompleteListener(task -> {
                if (isFinishing() || isDestroyed()) {
                    googleSignInActive = false;
                    return;
                }
                try {
                    startActivityForResult(client.getSignInIntent(), GOOGLE_SIGN_IN_REQUEST);
                } catch (Exception e) {
                    googleSignInActive = false;
                    Log.e(TAG, "Google sign-in intent failed", e);
                    sendAuthResult(null, "auth/gis-error");
                }
            });
        } catch (Exception e) {
            googleSignInActive = false;
            Log.e(TAG, "GoogleSignIn setup error", e);
            sendAuthResult(null, "auth/gis-error");
        }
    }

    private void sendAuthResult(String idToken, String error) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String tokenJs = idToken == null ? "null" : JSONObject.quote(idToken);
            String errorJs = error == null ? "null" : JSONObject.quote(error);
            String js = "window.__weekkitAndroidAuth && window.__weekkitAndroidAuth(" + tokenJs + "," + errorJs + ");";
            webView.evaluateJavascript(js, null);
        });
    }
}
