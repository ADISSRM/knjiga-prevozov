package si.rpb.knjigaprevozov;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

public class KpMonitorService extends Service {
  private static final String TAG = "KpMonitor";
  private static final String PREF = "kp_monitor";
  private static final String CHANNEL = "kp-notif";
  private static final int FOREGROUND_ID = 9999;
  private static final long POLL_MS = 60000L;

  private Handler handler;
  private Runnable pollTask;
  private PowerManager.WakeLock wakeLock;

  @Override public void onCreate() {
    super.onCreate();
    createChannel();
    PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
    if (pm != null) {
      wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "kp:monitor");
      wakeLock.setReferenceCounted(false);
    }
    handler = new Handler(Looper.getMainLooper());
    pollTask = new Runnable() { public void run() { runPoll(); } };
  }

  @Override public int onStartCommand(Intent intent, int flags, int startId) {
    startForeground(FOREGROUND_ID, buildPersistentNotification());
    if (wakeLock != null && !wakeLock.isHeld()) try { wakeLock.acquire(); } catch (Exception ignored) {}
    handler.removeCallbacks(pollTask);
    handler.postDelayed(pollTask, 8000);
    return START_STICKY;
  }

  @Override public void onDestroy() {
    handler.removeCallbacks(pollTask);
    if (wakeLock != null && wakeLock.isHeld()) try { wakeLock.release(); } catch (Exception ignored) {}
    super.onDestroy();
  }

  @Override public IBinder onBind(Intent intent) { return null; }

  private void createChannel() {
    if (Build.VERSION.SDK_INT >= 26) {
      NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
      if (nm == null) return;
      if (nm.getNotificationChannel(CHANNEL) == null) {
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Knjiga prevozov", NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("Objave razporeda, spremembe in novi odvozi");
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ch);
      }
    }
  }

  private Notification buildPersistentNotification() {
    Intent i = getPackageManager().getLaunchIntentForPackage(getPackageName());
    PendingIntent pi = (i == null) ? null : PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    Notification.Builder nb;
    if (Build.VERSION.SDK_INT >= 26) nb = new Notification.Builder(this, CHANNEL);
    else nb = new Notification.Builder(this);
    nb.setSmallIcon(R.drawable.ic_launcher)
      .setContentTitle("Knjiga prevozov")
      .setContentText("Poslušanje obvestil v ozadju")
      .setOngoing(true)
      .setPriority(Notification.PRIORITY_MIN);
    if (pi != null) nb.setContentIntent(pi);
    if (Build.VERSION.SDK_INT >= 26) nb.setCategory(Notification.CATEGORY_SERVICE);
    return nb.build();
  }

  private void runPoll() {
    new Thread(new Runnable() {
      public void run() {
        try { doPoll(); }
        catch (Exception e) { Log.w(TAG, "poll failed", e); }
        finally { handler.postDelayed(pollTask, POLL_MS); }
      }
    }).start();
  }

  private void doPoll() {
    SharedPreferences sp = getSharedPreferences(PREF, MODE_PRIVATE);
    if (!sp.getBoolean("monitoring", false)) return;
    String uid = sp.getString("uid", "");
    if (uid.isEmpty()) return;
    String apiKey = sp.getString("api_key", "");
    String projectId = sp.getString("project_id", "");
    if (apiKey.isEmpty() || projectId.isEmpty()) return;
    ensureToken(sp, apiKey);
    String idToken = sp.getString("id_token", "");
    boolean foreground = sp.getBoolean("app_foreground", false);

    String today = dateStr(0);
    String[] dates = { dateStr(-1), today, dateStr(1) };
    for (String d : dates) {
      String docId = d + "_" + uid;
      String url = "https://firestore.googleapis.com/v1/projects/" + projectId
          + "/databases/(default)/documents/crew/" + Uri.encode(docId) + "?key=" + apiKey;
      String body = httpGet(url, idToken);
      if (body == null) continue;
      String hash = sha256(body);
      String key = "last_hash_" + d;
      String prev = sp.getString(key, null);
      sp.edit().putString(key, hash).apply();
      if (prev != null && !prev.equals(hash) && !foreground) {
        postNotification("Razpored posodobljen",
            "Dispečer je posodobil razpored za " + d + ".", "kp-crew-" + d);
      }
    }
  }

  private void ensureToken(SharedPreferences sp, String apiKey) {
    long expiry = sp.getLong("token_expiry", 0);
    if (System.currentTimeMillis() < expiry - 60000L) return;
    String refreshToken = sp.getString("refresh_token", "");
    if (refreshToken.isEmpty()) return;
    try {
      URL url = new URL("https://securetoken.googleapis.com/v1/token?key=" + apiKey);
      HttpURLConnection c = (HttpURLConnection) url.openConnection();
      c.setRequestMethod("POST");
      c.setDoOutput(true);
      c.setConnectTimeout(15000);
      c.setReadTimeout(15000);
      c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
      String payload = "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(refreshToken, "UTF-8");
      try (OutputStream os = c.getOutputStream()) { os.write(payload.getBytes(StandardCharsets.UTF_8)); }
      if (c.getResponseCode() == 200) {
        String resp = readStream(c.getInputStream());
        JSONObject o = new JSONObject(resp);
        String newId = o.optString("id_token", "");
        String newRefresh = o.optString("refresh_token", refreshToken);
        int expiresIn = o.optInt("expires_in", 3600);
        long newExpiry = System.currentTimeMillis() + expiresIn * 1000L;
        sp.edit()
            .putString("id_token", newId.isEmpty() ? sp.getString("id_token", "") : newId)
            .putString("refresh_token", newRefresh)
            .putLong("token_expiry", newExpiry)
            .apply();
      }
    } catch (Exception e) { Log.w(TAG, "token refresh failed", e); }
  }

  private String httpGet(String url, String idToken) {
    try {
      HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
      c.setRequestMethod("GET");
      c.setConnectTimeout(15000);
      c.setReadTimeout(15000);
      if (idToken != null && !idToken.isEmpty()) c.setRequestProperty("Authorization", "Bearer " + idToken);
      int code = c.getResponseCode();
      if (code == 200) return readStream(c.getInputStream());
      if (code == 404) return "";
      return null;
    } catch (Exception e) { Log.w(TAG, "httpGet failed", e); return null; }
  }

  private static String readStream(java.io.InputStream in) throws Exception {
    StringBuilder sb = new StringBuilder();
    try (BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
      String line;
      while ((line = r.readLine()) != null) sb.append(line).append('\n');
    }
    return sb.toString();
  }

  private void postNotification(String title, String body, String tag) {
    try {
      NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
      if (nm == null) return;
      if (Build.VERSION.SDK_INT >= 33) {
        if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) return;
      }
      Intent i = getPackageManager().getLaunchIntentForPackage(getPackageName());
      PendingIntent pi = (i == null) ? null : PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
      Notification.Builder nb;
      if (Build.VERSION.SDK_INT >= 26) nb = new Notification.Builder(this, CHANNEL);
      else nb = new Notification.Builder(this);
      nb.setSmallIcon(R.drawable.ic_launcher)
        .setContentTitle(title)
        .setContentText(body)
        .setAutoCancel(true)
        .setVisibility(Notification.VISIBILITY_PUBLIC);
      if (pi != null) nb.setContentIntent(pi);
      if (Build.VERSION.SDK_INT < 26) nb.setPriority(Notification.PRIORITY_DEFAULT);
      int id = (tag == null || tag.isEmpty()) ? (int) System.currentTimeMillis() : tag.hashCode();
      nm.notify(id, nb.build());
    } catch (Exception ignored) {}
  }

  private static String dateStr(int offsetDays) {
    java.util.Calendar c = java.util.Calendar.getInstance();
    c.add(java.util.Calendar.DAY_OF_MONTH, offsetDays);
    int y = c.get(java.util.Calendar.YEAR);
    int m = c.get(java.util.Calendar.MONTH) + 1;
    int d = c.get(java.util.Calendar.DAY_OF_MONTH);
    return String.format("%04d-%02d-%02d", y, m, d);
  }

  private static String sha256(String s) {
    try {
      MessageDigest md = MessageDigest.getInstance("SHA-256");
      byte[] b = md.digest(s.getBytes(StandardCharsets.UTF_8));
      StringBuilder sb = new StringBuilder();
      for (byte x : b) sb.append(String.format("%02x", x));
      return sb.toString();
    } catch (Exception e) { return Integer.toString(s.hashCode()); }
  }
}
