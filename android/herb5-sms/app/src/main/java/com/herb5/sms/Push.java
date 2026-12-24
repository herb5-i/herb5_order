package com.herb5.sms;

import com.google.firebase.messaging.*;
import java.util.Map;

/** 사이트 → 구글 알림 → 이 휴대폰. 번호와 글은 잠겨서 와요. */
public class Push extends FirebaseMessagingService {
  @Override public void onNewToken(String t) { if (!H.key(this).isEmpty()) H.up(this, t); }
  @Override public void onMessageReceived(RemoteMessage r) { take(this, r.getData(), r.getSentTime()); }
  static void take(android.content.Context c, Map<String, String> d, long at) { String k = d.get("k"), id = d.get("id"), key = H.key(c); if (key.isEmpty()) return;
    if ("s".equals(k) && id != null && id.matches("ha[0-9a-f]{12}-\\d")) Sender.take(c, id, d.get("d"), at);
    else if ("off".equals(k) && H.hex(H.sha("off|" + key)).substring(0, 32).equals(d.get("a"))) H.cut(c); }
}
