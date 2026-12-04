package si.rpb.knjigaprevozov;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

public class MyFirebaseMessagingService extends FirebaseMessagingService {
  private static final String CHANNEL_ID = "kp_fcm";

  @Override
  public void onMessageReceived(RemoteMessage message) {
    super.onMessageReceived(message);
    String title = message.getNotification() != null ? message.getNotification().getTitle() : "Knjiga prevozov";
    String body = message.getNotification() != null ? message.getNotification().getBody() : (message.getData().get("body") != null ? message.getData().get("body") : "");
    if (title == null || title.isEmpty()) title = "Knjiga prevozov";
    showNotification(title, body);
  }

  @Override
  public void onNewToken(String token) {
    super.onNewToken(token);
    // Token bo posredovan v WebView/JS prek MainActivity ob naslednjem zagonu
    getSharedPreferences("kp", MODE_PRIVATE).edit().putString("fcm_token", token).apply();
  }

  private void showNotification(String title, String body) {
    NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Obvestila Knjiga prevozov", NotificationManager.IMPORTANCE_HIGH);
      ch.setDescription("Obvestila o spremembah razporeda prevozov");
      if (nm != null) nm.createNotificationChannel(ch);
    }
    Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
    NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL_ID)
        .setSmallIcon(android.R.drawable.ic_dialog_info)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
        .setAutoCancel(true)
        .setSound(sound)
        .setPriority(NotificationCompat.PRIORITY_HIGH);
    if (nm != null) nm.notify((int) System.currentTimeMillis(), b.build());
  }
}