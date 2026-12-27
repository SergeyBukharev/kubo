package site.buharev.kubo;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;

public final class GameActivity extends Activity {
    private WebView game;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(0xff211c54);
        // Older Android versions fit the system bars and resize for the IME by default.
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets area = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(area.left, area.top, area.right, area.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        game = new WebView(this);
        game.setBackgroundColor(0xff211c54);
        game.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        WebSettings settings = game.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        game.setWebChromeClient(new WebChromeClient());
        game.setWebViewClient(new LocalClient());
        frame.addView(game);
        setContentView(frame);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        game.loadUrl(Routes.launch(getIntent().getDataString()));
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (Intent.ACTION_VIEW.equals(intent.getAction())) {
            setIntent(intent);
            game.loadUrl(Routes.launch(intent.getDataString()));
        }
    }

    @SuppressWarnings("deprecation") // System back on Android 8 through 12.
    @Override public void onBackPressed() {
        handleBack();
    }

    private void handleBack() {
        game.evaluateJavascript("window.dispatchEvent(new Event('kubo-back',{cancelable:true}))", result -> {
            if ("false".equals(result) || isDestroyed()) return;
            // The game handles editor, test and dialog navigation itself.
            // Replaying the whole URL history would reopen an editor the user just left.
            if ("licenses.html".equals(Routes.asset(game.getUrl())) && game.canGoBack()) game.goBack();
            else moveTaskToBack(true);
        });
    }

    @Override protected void onResume() {
        super.onResume();
        game.onResume();
    }

    @Override protected void onPause() {
        game.onPause();
        super.onPause();
    }

    @Override protected void onDestroy() {
        ((FrameLayout) game.getParent()).removeView(game);
        game.destroy();
        super.onDestroy();
    }

    private static String mime(String path) {
        switch (path.substring(path.lastIndexOf('.') + 1)) {
            case "html": return "text/html";
            case "css": return "text/css";
            case "js":
            case "mjs": return "text/javascript";
            case "json": return "application/json";
            case "svg": return "image/svg+xml";
            case "woff2": return "font/woff2";
            case "mp3": return "audio/mpeg";
            case "png": return "image/png";
            case "webp": return "image/webp";
            default: return "application/octet-stream";
        }
    }

    private final class LocalClient extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            if (Routes.page(url)) return false;
            if (request.isForMainFrame() && request.hasGesture() && url.startsWith(Routes.PUBLIC)) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
                } catch (ActivityNotFoundException ignored) {
                    // A phone without a browser can still play the bundled map.
                    game.loadUrl(Routes.launch(url));
                }
            }
            return true;
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            String path = Routes.asset(url);
            if (path != null && "GET".equals(request.getMethod()) && (!request.isForMainFrame() || Routes.page(url))) {
                try {
                    InputStream file = getAssets().open(path);
                    String type = mime(path);
                    WebResourceResponse response = new WebResourceResponse(type,
                            type.startsWith("text/") ? "UTF-8" : null, file);
                    if ("text/html".equals(type)) {
                        response.setResponseHeaders(Collections.singletonMap("Content-Security-Policy",
                                "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                                + "img-src 'self' data: blob:; frame-src 'none'; object-src 'none'; base-uri 'self'"));
                    }
                    return response;
                } catch (IOException ignored) {
                    // Return a local error instead of trying to reach a server.
                }
            }
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
    }
}
