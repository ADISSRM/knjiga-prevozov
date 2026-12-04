package si.rpb.knjigaprevozov;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/**
 * Aplikacija »Knjiga prevozov«: celotna spletna aplikacija je vgrajena v assets/www in se
 * prikaže v WebView. Datoteke se strežejo prek https naslova appassets.androidapp.com
 * (shouldInterceptRequest), ker Firebase prijava in shramba zahtevata pravi https izvor.
 */
public class MainActivity extends Activity {
  private static final String HOST = "appassets.androidapp.com";
  private static final String BASE = "https://" + HOST + "/";
  private WebView web;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    web = new WebView(this);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setBuiltInZoomControls(false);
    s.setSupportZoom(false);
    if (Build.VERSION.SDK_INT >= 21) s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    s.setUserAgentString(s.getUserAgentString() + " KnjigaPrevozovApp/2.0");

    web.setBackgroundColor(0xFF0D1A2C);
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
        Uri u = req == null ? null : req.getUrl();
        if (u == null || !HOST.equals(u.getHost())) return null;
        String path = u.getPath();
        if (path == null || path.length() == 0 || "/".equals(path)) path = "/index.html";
        if (path.startsWith("/")) path = path.substring(1);
        WebResourceResponse r = asset("www/" + path, type(path));
        if (r == null && path.indexOf('.') < 0) r = asset("www/index.html", "text/html");
        if (r != null) return r;
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", noCache(),
            new ByteArrayInputStream("Ni najdeno".getBytes()));
      }

      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
        return req != null && open(req.getUrl());
      }

      @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
        return open(Uri.parse(url));
      }

      private boolean open(Uri u) {
        if (u == null) return false;
        if (HOST.equals(u.getHost())) return false;   // ostane v aplikaciji
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {}
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient());
    setContentView(web);
    if (state != null) web.restoreState(state);
    else web.loadUrl(BASE + "index.html");
  }

  private WebResourceResponse asset(String name, String mime) {
    try {
      return new WebResourceResponse(mime, null, 200, "OK", cacheHeaders(name), getAssets().open(name));
    } catch (IOException e) {
      return null;
    }
  }

  private static Map<String, String> noCache() {
    Map<String, String> m = new HashMap<>();
    m.put("Cache-Control", "no-store");
    return m;
  }

  private static Map<String, String> cacheHeaders(String name) {
    Map<String, String> m = new HashMap<>();
    boolean versioned = name.endsWith(".png") || name.endsWith(".js") || name.endsWith(".css");
    m.put("Cache-Control", versioned ? "public, max-age=86400" : "no-cache");
    return m;
  }

  private static String type(String p) {
    if (p.endsWith(".html")) return "text/html";
    if (p.endsWith(".js")) return "text/javascript";
    if (p.endsWith(".css")) return "text/css";
    if (p.endsWith(".png")) return "image/png";
    if (p.endsWith(".svg")) return "image/svg+xml";
    if (p.endsWith(".webmanifest")) return "application/manifest+json";
    if (p.endsWith(".json")) return "application/json";
    if (p.endsWith(".woff2")) return "font/woff2";
    if (p.endsWith(".ttf")) return "font/ttf";
    return "application/octet-stream";
  }

  @Override protected void onSaveInstanceState(Bundle out) {
    super.onSaveInstanceState(out);
    if (web != null) web.saveState(out);
  }

  @Override public void onBackPressed() {
    if (web != null && web.canGoBack()) web.goBack();
    else super.onBackPressed();
  }

  @Override protected void onPause() {
    super.onPause();
    if (web != null) web.onPause();
  }

  @Override protected void onResume() {
    super.onResume();
    if (web != null) web.onResume();
  }

  @Override protected void onDestroy() {
    if (web != null) web.destroy();
    super.onDestroy();
  }
}
