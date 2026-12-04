package si.rpb.knjigaprevozov;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

/**
 * Prejemanje potisnih sporočil (FCM) in prikaz sistemskega obvestila, ko je aplikacija v ospredju.
 * Ko je aplikacija v ozadju ali zaprta, obvestilo z »notification« delom prikaže sistem sam
 * (z istim kanalom kp-notif in istim tagom), zato tu ne podvajamo.
 */
public class MyFirebaseMessagingService extends FirebaseMessagingService {
  private static final String CHANNEL_ID = "kp-notif";

  @Override
  public void onMessageReceived(RemoteMessage message) {
    super.onMessageReceived(message);
    String title = message.getNotification() != null ? message.getNotification().getTitle() : null;
    String body = message.getNotification() != null ? message.getNotification().getBody() : null;
    if (body == null && message.getData() != null) body = message.getData().get("body");
    if (title == null || title.isEmpty()) title = "Knjiga prevozov";
    if (body == null) body = "";
    String tag = message.getData() != null ? message.getData().get("tag") : null;
    if (tag == null || tag.isEmpty()) tag = message.getData() != null ? message.getData().get("docId") : null;
    showNotification(title, body, tag);
  }

  @Override
  public void onNewToken(String token) {
    super.onNewToken(token);
    // shrani na isto mesto, od koder bere MainActivity.getFcmToken()
    getSharedPreferences("kp_fcm", MODE_PRIVATE).edit().putString("token", token).apply();
  }

  private void showNotification(String title, String body, String tag) {
    NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
    if (nm == null) return;
    if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL_ID) == null) {
      NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Knjiga prevozov", NotificationManager.IMPORTANCE_DEFAULT);
      ch.setDescription("Objave razporeda, spremembe in novi odvozi");
      ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
      nm.createNotificationChannel(ch);
    }
    Intent i = getPackageManager().getLaunchIntentForPackage(getPackageName());
    PendingIntent pi = (i == null) ? null : PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL_ID)
        .setSmallIcon(R.drawable.ic_launcher)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
        .setAutoCancel(true)
        .setPriority(NotificationCompat.PRIORITY_DEFAULT);
    if (pi != null) b.setContentIntent(pi);
    int id = (tag == null || tag.isEmpty()) ? (int) System.currentTimeMillis() : tag.hashCode();
    try { nm.notify(id, b.build()); } catch (Exception ignored) {}
  }
}
