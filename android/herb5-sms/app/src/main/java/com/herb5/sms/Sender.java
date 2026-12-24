package com.herb5.sms;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.telephony.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/** 사이트가 시킨 문자를 이 휴대폰 번호로 보내요. */
final class Sender {
  static synchronized void take(Context c, String id, String enc, long sentAt) { SharedPreferences p = H.sp(c); String key = H.key(c); if (key.isEmpty()) return;
    String done = p.getString("ids", ""); if (done.contains(id + ";")) return;   // 같은 부탁이 두 번 와도 한 번만
    p.edit().putString("ids", (done.length() > 6000 ? done.substring(done.length() - 4000).replaceFirst("^[^;]*;", "") : done) + id + ";").commit();
    String to = ""; try { if (enc == null) { H.Res r = H.post(c, "job", new JSONObject().put("id", id)); if (r.code != 200) { fail(c, id, "모르는 번호", "net"); return; } enc = r.j.getString("d"); }
      JSONObject m = H.open(key, enc); if (!id.equals(m.getString("id"))) return; String n = to = m.getString("n"), pic = m.optString("p"); long late = System.currentTimeMillis() - sentAt;
      if (sentAt > 0 && late > 120000 && late < 864e5) { fail(c, id, n, "late"); return; }   // 늦게 온 부탁은 안 보내요 (사이트는 이미 실패로 보고 다시 보낼 수 있어요)
      if (!H.sw(c, "send")) { fail(c, id, n, "off"); return; } if (!Perm.has(c, Perm.SMS[0])) { fail(c, id, n, "perm"); H.note(c, "문자를 못 보냈어요", "문자 권한이 꺼져 있어요. 앱을 열어 허용해 주세요"); return; }
      send(c, id, n, m.getString("m"), pic); SystemClock.sleep(350); } catch (Exception e) { H.sp(c).edit().remove("w_" + id).commit(); new java.io.File(Mms.dir(c), id + ".pdu").delete(); String w = String.valueOf(e.getMessage()); fail(c, id, to, w.equals("net") || w.equals("pic") || w.equals("big") ? w : "x-" + e.getClass().getSimpleName()); } }   // 못 보내면 까닭을 꼭 남겨요
  private static void send(Context c, String id, String n, String m, String pic) throws Exception { SmsManager s = Build.VERSION.SDK_INT >= 31 ? c.getSystemService(SmsManager.class) : SmsManager.getDefault(); int sub = SubscriptionManager.getDefaultSmsSubscriptionId(); if (sub != SubscriptionManager.INVALID_SUBSCRIPTION_ID) s = Build.VERSION.SDK_INT >= 31 ? s.createForSubscriptionId(sub) : SmsManager.getSmsManagerForSubscriptionId(sub);
    if (pic.matches("hp[0-9a-f]{12}")) { H.sp(c).edit().putInt("w_" + id, 1).commit(); PendingIntent p = PendingIntent.getBroadcast(c, 0, new Intent(c, SentIn.class).setData(Uri.parse("h5:" + id + "/m")).putExtra("id", id).putExtra("n", n).putExtra("k", "m"), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); Mms.send(c, s, id, n, m, pic, p); prog(c, 1, 0); return; }
    ArrayList<String> parts = s.divideMessage(m); ArrayList<PendingIntent> pi = new ArrayList<>(); for (int i = 0; i < parts.size(); i++) pi.add(PendingIntent.getBroadcast(c, 0, new Intent(c, SentIn.class).setData(Uri.parse("h5:" + id + "/" + i)).putExtra("id", id).putExtra("n", n), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
    H.sp(c).edit().putInt("w_" + id, parts.size()).commit(); prog(c, 1, 0); if (parts.size() == 1) s.sendTextMessage(n, null, m, pi.get(0), null); else s.sendMultipartTextMessage(n, null, parts, pi, null); LATE.schedule(() -> stuck(c, id), 12, TimeUnit.SECONDS); }
  // 12초가 지나도 답이 없으면: 안드로이드가 '계속 보낼까요?'를 묻고 있을 때가 많아요 → 사이트와 이 휴대폰에 알려요
  private static final ScheduledExecutorService LATE = Executors.newSingleThreadScheduledExecutor(); private static long told;
  private static void stuck(Context c, String id) { synchronized (Sender.class) { if (H.sp(c).getInt("w_" + id, 0) <= 0) return; H.report(c, id, "Wait", "ask"); if (System.currentTimeMillis() - told > 60000) { told = System.currentTimeMillis(); H.note(c, "문자가 기다리고 있어요", "문자를 계속 보낼지 묻는 창이 떠 있으면 [허용]을 눌러 주세요"); } } H.flush(c); }
  private static void fail(Context c, String id, String n, String why) { if (!n.isEmpty()) H.log(c, "sent", n, true); H.report(c, id, "Failed", why); H.flush(c); }
  // 안드로이드가 '나갔어요 / 못 나갔어요'를 알려 주면 (여러 조각이면 다 나가야 보냄)
  static synchronized boolean result(Context c, String id, String n, String kind, int code) { SharedPreferences p = H.sp(c); int w = p.getInt("w_" + id, 0); if (kind.equals("m")) new java.io.File(Mms.dir(c), id + ".pdu").delete(); if (w <= 0) return false; boolean ok = code == Activity.RESULT_OK;
    if (ok && w > 1) { p.edit().putInt("w_" + id, w - 1).commit(); return false; } p.edit().remove("w_" + id).commit(); H.log(c, "sent", n, !ok); H.report(c, id, ok ? "Sent" : "Failed", ok ? "" : kind + code); prog(c, 0, 1); return true; }
  // 보내는 중 숫자 (앱 화면 · 상태창)
  static synchronized void prog(Context c, int q, int d) { SharedPreferences p = H.sp(c); long now = System.currentTimeMillis(); boolean old = now - p.getLong("pt", 0) > 90000; int Q = (old ? 0 : p.getInt("pq", 0)) + q, D = Math.min(Q, (old ? 0 : p.getInt("pd", 0)) + d); p.edit().putInt("pq", Q).putInt("pd", D).putLong("pt", now).commit();
    Notification.Builder b = new Notification.Builder(c, App.CH).setSmallIcon(R.drawable.st).setColor(0xFF1F6B43).setOnlyAlertOnce(true).setContentIntent(H.openApp(c)).setTimeoutAfter(120000); if (D < Q) b.setContentTitle("문자를 보내고 있어요").setContentText(D + " / " + Q + "건").setProgress(Q, D, false); else b.setContentTitle("문자 " + Q + "건을 처리했어요").setAutoCancel(true); c.getSystemService(NotificationManager.class).notify(1, b.build()); }
}
