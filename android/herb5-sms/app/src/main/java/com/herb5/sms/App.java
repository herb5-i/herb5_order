package com.herb5.sms;

import android.app.*;
import com.google.firebase.*;

/** Firebase에 등록한 안드로이드 앱 값 (google-services.json) · '공개돼도 되는 값'이에요. */
public class App extends Application {
  static final String CH = "send", CH_BAD = "bad";
  @Override public void onCreate() { super.onCreate();
    NotificationManager nm = getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel(CH, "문자 보내는 중", NotificationManager.IMPORTANCE_LOW));
    nm.createNotificationChannel(new NotificationChannel(CH_BAD, "확인이 필요해요", NotificationManager.IMPORTANCE_HIGH));
    if (!BuildConfig.FB_APP.isEmpty()) FirebaseApp.initializeApp(this, new FirebaseOptions.Builder().setProjectId("herb5-order").setGcmSenderId("757222281508")
      .setApiKey("AIzaSyAVRgh_rOImDLIfe1D6E71hAL3WpHANR-4").setApplicationId(BuildConfig.FB_APP).build());
  }
}
