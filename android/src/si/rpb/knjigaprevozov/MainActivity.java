package si.rpb.knjigaprevozov;

import android.app.Activity;
import android.app.Notification;
import android.content.SharedPreferences;
import android.os.PowerManager;
import android.provider.Settings;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/**
 * Aplikacija »Knjiga prevozov«: celotna spletna aplikacija je vgrajena v assets/www in se
 * prikaže v WebView. Datoteke se strežejo prek https naslova appassets.androidapp.com
 * (shouldInterceptRequest), ker Firebase prijava in shramba zahtevata pravi https izvor.
 *
 * Obvestila: WebView ne podpira Web Notifications API, zato aplikacija kliče window.Android.notify(...),
 * ki objavi sistemsko obvestilo prek nativnega mostu.
 */
public class MainActivity extends Activity {
  private static final String HOST = "appassets.androidapp.com";
  private static final String BASE = "https://" + HOST + "/";
  private static final String NOTIF_CHANNEL = "kp-notif";
  private WebView web;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    createNotificationChannel();
    requestNotificationPermissionIfNeeded();
    requestBatteryOptimizationExemption();
    // FCM: nativna storitev prejema push obvestila tudi ob zaprti aplikaciji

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
    web.addJavascriptInterface(new JsBridge(this), "Android");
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
    setForegroundFlag(true);
    // zahtevaj Firebase konfiguracijo iz spletne aplikacije (za FCM token)
    if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('kp-request-fcm-config'))", null);
  }

  private void createNotificationChannel() {
    if (Build.VERSION.SDK_INT >= 26) {
      NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
      if (nm == null) return;
      NotificationChannel ch = new NotificationChannel(NOTIF_CHANNEL, "Knjiga prevozov", NotificationManager.IMPORTANCE_DEFAULT);
      ch.setDescription("Objave razporeda, spremembe in novi odvozi");
      nm.createNotificationChannel(ch);
    }
  }

  private void requestNotificationPermissionIfNeeded() {
    if (Build.VERSION.SDK_INT >= 33) {
      if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
        requestPermissions(new String[]{ android.Manifest.permission.POST_NOTIFICATIONS }, 1001);
      }
    }
  }

  private void requestBatteryOptimizationExemption() {
    if (Build.VERSION.SDK_INT < 23) return;
    try {
      PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
      if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
        Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
        i.setData(Uri.parse("package:" + getPackageName()));
        startActivity(i);
      }
    } catch (Exception ignored) {}
  }

  void startMonitorService() {
    try {
      Intent i = new Intent(this, KpMonitorService.class);
      if (Build.VERSION.SDK_INT >= 26) startForegroundService(i);
      else startService(i);
    } catch (Exception ignored) {}
  }

  void setForegroundFlag(boolean v) {
    try { getSharedPreferences("kp_monitor", Context.MODE_PRIVATE).edit().putBoolean("app_foreground", v).apply(); } catch (Exception ignored) {}
  }

  public static class JsBridge {
    private final MainActivity a;
    JsBridge(MainActivity a){ this.a = a; }

    @JavascriptInterface
    public boolean notificationsEnabled() {
      if (Build.VERSION.SDK_INT >= 33) {
        return a.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
      }
      return true;
    }

    @JavascriptInterface
    public void requestNotificationPermission() {
      if (Build.VERSION.SDK_INT >= 33) {
        a.requestPermissions(new String[]{ android.Manifest.permission.POST_NOTIFICATIONS }, 1001);
      }
    }

    @JavascriptInterface
    public void setMonitorAuth(String apiKey, String projectId, String uid, String idToken, String refreshToken, long expiresIn) {
      try {
        SharedPreferences sp = a.getSharedPreferences("kp_monitor", Context.MODE_PRIVATE);
        long expiry = System.currentTimeMillis() + Math.max(60, expiresIn) * 1000L;
        sp.edit()
          .putString("api_key", apiKey == null ? "" : apiKey)
          .putString("project_id", projectId == null ? "" : projectId)
          .putString("uid", uid == null ? "" : uid)
          .putString("id_token", idToken == null ? "" : idToken)
          .putString("refresh_token", refreshToken == null ? "" : refreshToken)
          .putLong("token_expiry", expiry)
          .putBoolean("monitoring", uid != null && !uid.isEmpty())
          .apply();
        if (uid != null && !uid.isEmpty()) a.startMonitorService();
      } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public void stopMonitor() {
      try { a.getSharedPreferences("kp_monitor", Context.MODE_PRIVATE).edit().putBoolean("monitoring", false).putString("uid", "").apply(); } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public void setFirebaseConfig(String json) {
      try {
        if (json == null || json.isEmpty()) return;
        JSONObject o = new JSONObject(json);
        String apiKey = o.optString("apiKey", "");
        String appId = o.optString("appId", "");
        String projectId = o.optString("projectId", "");
        String senderId = o.optString("messagingSenderId", "");
        if (apiKey.isEmpty() || appId.isEmpty() || projectId.isEmpty() || senderId.isEmpty()) return;
        if (FirebaseApp.getApps(a).isEmpty()) {
          FirebaseOptions opts = new FirebaseOptions.Builder()
              .setApiKey(apiKey)
              .setApplicationId(appId)
              .setProjectId(projectId)
              .setGcmSenderId(senderId)
              .build();
          FirebaseApp.initializeApp(a, opts);
        }
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
          if (!task.isSuccessful()) return;
          String token = task.getResult();
          if (token == null || token.isEmpty()) return;
          a.getSharedPreferences("kp_fcm", Context.MODE_PRIVATE).edit().putString("token", token).apply();
          if (a.web != null) {
            a.web.evaluateJavascript("window.onFcmToken && window.onFcmToken('" + token.replace("'", "\\'") + "')", null);
          }
        });
      } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public String getFcmToken() {
      try { return a.getSharedPreferences("kp_fcm", Context.MODE_PRIVATE).getString("token", ""); }
      catch (Exception e) { return ""; }
    }

    @JavascriptInterface
    public void notify(String title, String body, String tag) {
      if (Build.VERSION.SDK_INT >= 33 && a.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
      NotificationManager nm = (NotificationManager) a.getSystemService(Context.NOTIFICATION_SERVICE);
      if (nm == null) return;
      Intent i = a.getPackageManager().getLaunchIntentForPackage(a.getPackageName());
      PendingIntent pi = (i == null) ? null : PendingIntent.getActivity(a, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
      Notification.Builder nb;
      if (Build.VERSION.SDK_INT >= 26) nb = new Notification.Builder(a, NOTIF_CHANNEL);
      else nb = new Notification.Builder(a);
      nb.setSmallIcon(R.drawable.ic_launcher)
        .setContentTitle(title == null ? "Knjiga prevozov" : title)
        .setContentText(body == null ? "" : body)
        .setAutoCancel(true);
      if (pi != null) nb.setContentIntent(pi);
      if (Build.VERSION.SDK_INT < 26) nb.setPriority(Notification.PRIORITY_DEFAULT);
      int id = (tag == null || tag.isEmpty()) ? (int) System.currentTimeMillis() : tag.hashCode();
      try { nm.notify(id, nb.build()); } catch (Exception ignored) {}
    }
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
    setForegroundFlag(false);
  }

  @Override protected void onResume() {
    super.onResume();
    if (web != null) web.onResume();
    setForegroundFlag(true);
    // ob vrnitvi v ospredje obvesti spletno aplikacijo, da osveži stanje
    if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('kp-resume'))", null);
  }

  @Override protected void onDestroy() {
    if (web != null) web.destroy();
    super.onDestroy();
  }
}